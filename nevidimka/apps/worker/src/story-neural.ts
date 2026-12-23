import { execFile } from "node:child_process";
import { copyFile, writeFile, readFile } from "node:fs/promises";
import { join } from "node:path";
import { promisify } from "node:util";
import type { StoryScene } from "@nevidimka/db";
import type { Narration } from "./story-audio.js";
import type { StoryTools } from "./story-director.js";

const run = promisify(execFile);

// One offline synthesis batch per film, addressed by scene number so retries
// and original audio never shift the narration to a different photograph.
const synth = String.raw`
import sys,json,re,wave,numpy as np
sys.path.insert(0,sys.argv[1])
from piper_tts import PiperVoice,SynthesisConfig
model=PiperVoice.load(sys.argv[2])
rate=model.config.sample_rate
results=[]
for index,row in enumerate(json.load(open("speech.json",encoding="utf8"))):
    text=row["text"]
    audio=np.zeros(0)
    cues=[]
    wait=row.get("pause",{})
    delay=0
    point=0
    for seg in re.finditer(r'[^.!?…]+[.!?…]*[»”]?',text):
        phrase=seg.group().strip()
        if not phrase:continue
        at=seg.start()+len(seg.group())-len(seg.group().lstrip())
        gap=.19 if at else .13
        if at==wait.get("pos"):
            delay=wait["seconds"]
            point=.32+len(audio)/rate
            gap=delay
        audio=np.concatenate((audio,np.zeros(round(rate*gap))))
        conf=SynthesisConfig(length_scale=1.17,noise_scale=.43,noise_w_scale=.29)
        spoken=phrase.replace("«","").replace("»","")
        pieces=[np.frombuffer(c.audio_int16_bytes,dtype="<i2")/32768 for c in model.synthesize(spoken,syn_config=conf)]
        if not pieces: continue
        a=np.concatenate(pieces)
        ids=np.flatnonzero(abs(a)>.008)
        if not len(ids):continue
        a=a[max(0,ids[0]-int(.035*rate)):ids[-1]+int(.075*rate)]
        if phrase.startswith("«"):
            a=np.interp(np.arange(0,len(a),.935),np.arange(len(a)),a)
        rms=np.sqrt(np.mean(a*a))
        a=.88*np.tanh(a*min(2.7,.195/max(rms,.01)))
        for m in re.finditer(r'\S+',seg.group().strip()):
            cues.append([at+m.start(),(len(audio)+len(a)*m.start()/len(phrase))/rate])
        audio=np.concatenate((audio,a))
    with wave.open("voice-%d.wav"%index,"wb") as f:
        f.setparams((1,2,rate,0,'NONE','NONE'))
        f.writeframes((audio*32767).astype("<i2").tobytes())
    results.append(dict(duration=len(audio)/rate,cues=cues,delay=delay,point=point))
json.dump(results,open("timings.json","w"))
`;

interface Take {
  duration: number;
  cues: [number, number][];
  delay: number;
  point: number;
}
export async function speechBatch(cwd: string, scenes: StoryScene[], tools: StoryTools) {
  if (!tools.engine || !tools.voice) throw new Error("Missing voice");
  await writeFile(
    join(cwd, "speech.json"),
    JSON.stringify(scenes.slice(0, -1).map(({ text, pause }) => ({ text, pause }))),
  );
  await run("python", ["-I", "-B", "-c", synth, tools.engine, tools.voice], {
    cwd,
    timeout: 90000,
    windowsHide: true,
  });
  const takes: Take[] = JSON.parse(await readFile(join(cwd, "timings.json"), "utf8"));
  return async (index: number, max: number): Promise<Narration> => {
    const take = takes[index];
    if (!take?.cues.length || !(take.duration > 0.25)) throw new Error("Empty voice");
    const speed = take.delay ? 1 : Math.max(1, take.duration / (max + 1.5));
    if (speed > 1.45 || take.duration > 26) throw new Error("Voice too long");
    await copyFile(join(cwd, "voice-" + index + ".wav"), join(cwd, "speech.wav"));
    return {
      duration: take.duration / speed,
      speed,
      cues: take.cues.map(([p, t]) => [p, 0.32 + t / speed]),
      gap: take.delay ? { at: take.point, seconds: take.delay } : undefined,
    };
  };
}

export interface ShotTime {
  start: number;
  seconds: number;
  text: string;
  gap?: Narration["gap"];
}

// Felt piano, room tone and sparse diegetic sounds. Timings are derived from
// the final edit, after actual speech durations and original sound are known.
const score = String.raw`
import json,wave,math,numpy as np,re
config=json.load(open("score.json",encoding="utf8"))
data=config["times"]
active=config.get("direction") in ("work","health","journey")
s=24000
n=round(s*(data[-1]['start']+data[-1]['seconds']+.3))
mix=np.zeros((n,2))
rng=np.random.default_rng(1701)
tau=np.pi*2
def add(at,a,pan=0.):
    start=round(at*s)
    a=a[:max(0,n-start)]
    if len(a):mix[start:start+len(a)]+=a[:,None]*np.sqrt([1-pan,1+pan])
def time(d):return np.arange(round(d*s))/s
def note(at,key,volume,pan):
    t=time(4.4)
    f=440*2**((key-69)/12)
    w=tau*f*t
    a=(np.sin(w)+.6*np.sin(w*1.0014)+.32*np.sin(w*.9985))*.48*np.exp(-t*(.52+.002*f))
    for j,v in [(2,.29),(3,.15),(4,.055),(6,.033)]:a+=v*np.sin(w*(j+.00009*j**3)+.19*j)*np.exp(-t*(.44+j*.37))
    a+=rng.normal(0,.044,len(t))*np.exp(-t*55)
    a*=volume*np.minimum(1,t/.012)*np.minimum(1,(t[-1]-t)/.48)
    add(at,a,pan)
    add(at+.053,a*.145,-pan)
    add(at+.313,a*.095,pan*.51)
def click(at):
    t=time(.12)
    for off,p in [(0,.12),(.042,.084)]:
        add(at+off,p*(rng.normal(0,.41,len(t))*np.exp(-t*115)+np.sin(tau*165*t)*np.exp(-t*49)),.1)
chords=[(38,57,64,65,69),(34,53,60,62,65),(41,57,60,65,69),(36,55,62,64,67),(38,53,57,64,65),(31,50,57,58,62)]
if active:
    chords=[(40,55,59,66,67),(36,55,60,64,67),(31,55,59,62,69),(38,57,62,66,69)]
    step={"work":.72,"health":.56,"journey":.81}[config["direction"]]
click(.13)
for i,row in enumerate(data):
    start,d,txt=row['start'],row['seconds'],row['text'].lower()
    if row.get('gap'):
        g=row['gap']
        at=start+g['at']
        t=time(g['seconds']+.6)
        add(at-.14,(rng.normal(0,.006,len(t))+.002*np.sin(tau*100*t))*np.minimum(1,t*8)*np.minimum(1,(t[-1]-t)*5))
        for k in range(g['seconds']):
            u=time(.061)
            add(at+.41+k,rng.normal(0,.012,len(u))*np.exp(-u*64))
        click(start+d-.26)
        continue
    chord=chords[i%len(chords)] if i+1<len(data) else chords[2]
    if active and i+1<len(data):
        for k in range(int(d/step)):
            t=time(.39)
            freq=440*2**((chord[[0,2,1,3][k%4]]-69)/12)
            tone=(np.sin(tau*freq*t)+.32*np.sin(tau*2.01*freq*t))*np.exp(-t*11)
            add(start+.08+step*k,.031*tone*np.minimum(t/.009,1),.24*(-1)**k)
    offsets=(.08,.12,step,step*2,step*3) if active else (.08,.23,.98,1.7,2.64)
    for j,offset in enumerate(offsets):
        if j>2 and (i+j)%4==1:continue
        note(start+offset,chord[j],(.075 if i==0 or i==len(data)-1 else .055)*[.9,.68,.56,.76,.56][j],(j-2)*.17)
    if re.search('засвист|свистит чайник',txt):
        t=time(2.34)
        add(start+.25,.023*np.sin(tau*(1360*t+43*t*t))*np.sin(np.pi*t/2.34)**2,-.35)
    elif re.search('дожд|ливень|кассет|плёнк[аиу] |магнитофон',txt):
        t=time(d)
        add(start,.004*rng.normal(size=len(t))*np.sin(np.pi*t/d))
    if re.search('чашк|стакан|ложк|чай буд',txt):
        t=time(.42)
        add(start+.17,.018*sum(np.sin(tau*f*t) for f in (1196,1978,2777))*np.exp(-t*13),.37)
click(n/s-1.08)
mix*=np.minimum(1,np.maximum(0,np.arange(n)[::-1]/s-.3))[:,None]
with wave.open("music.wav","wb") as f:
    f.setparams((2,2,s,0,'NONE','NONE'))
    f.writeframes((mix.clip(-.95,.95)*32767).astype("<i2").tobytes())
`;

export async function documentaryScore(cwd: string, times: ShotTime[], direction?: string) {
  await writeFile(join(cwd, "score.json"), JSON.stringify({ times, direction }));
  await run("python", ["-I", "-B", "-c", score], { cwd, timeout: 30000, windowsHide: true });
  return (
    "[0:a]asplit=2[lead][key];[1:a]aresample=48000,volume=1.32[music];" +
    "[music][key]sidechaincompress=threshold=0.052:ratio=2.1:attack=75:release=490[bed];" +
    "[lead][bed]amix=inputs=2:duration=first:normalize=0,alimiter=limit=0.905:level=false:latency=true[mix]"
  );
}
