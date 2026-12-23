"""Prepare a local mobile voice note and cut the ordered clips to its words."""
import argparse
import json
import re
from shutil import copyfile
import subprocess
import sys
import wave
from pathlib import Path

import numpy as np

from limits import limit
from montage import inspect, ff, render, source, IMAGE
from timing import align, duration, recognize


def plan_scenes(words, times, seconds, lengths):
    """Use new clips in upload order, cut on a word, and prefer unused footage."""
    if not lengths or not words or len(times) != len(words):
        raise ValueError("no-speech")
    ends = times[1:] + [seconds + .28]
    used = [0.] * len(lengths)
    cursor = 0
    scenes = []
    for _ in range(32):
        if cursor == len(words):
            break
        start = times[cursor] if cursor else 0
        # Let a short isolated word or pause select a longer available take.
        order = range(len(lengths))
        candidates = [k for k in order if lengths[k] >= .5 and ends[cursor]-start <= lengths[k]+.32]
        if not candidates:
            raise ValueError("short")
        remaining = seconds+.28-start
        slots = 32-len(scenes)
        # Leave slack for word boundaries and short tails at the end of a clip.
        budget = min(remaining, max((seconds+.28)/28, remaining/slots))
        min_span = ends[cursor]-start
        fresh = [k for k in candidates if lengths[k]-used[k]+.001 >= min_span]
        roomy = [k for k in fresh if lengths[k]-used[k]+.001 >= budget]
        shot = min(roomy or fresh or candidates, key=lambda k: (used[k]>0, bool(scenes and scenes[-1]["shot"]==k),
                                                               used[k]/lengths[k],k))
        unused = sum(u == 0 for u in used)
        # Brisk opening and shorter bridge cuts. Hold on the last sentence.
        pace=(1.85,2.25,1.65,2.55)[len(scenes)%4] if len(lengths)>=4 else 3.25
        capacity=lengths[shot]-used[shot]+.001 if fresh else lengths[shot]+.32
        target = min(capacity,max(min(pace,max(1.35,remaining/max(1,unused))),budget))
        if unused <= 1 and remaining < 4 and remaining <= capacity:
            target = remaining
        possible = [j for j in range(cursor,len(words)) if ends[j]-start <= capacity]
        def cost(j):
            token=words[j].rstrip('»”"')
            penalty=0 if token.endswith((".","?","!","…")) else .45 if token.endswith((",",":")) else 1.15
            if token.lower() in {"в","у","к","и","с","за","до","по","со","на","но","не","от","а"}:
                penalty+=1.2
            return (abs(ends[j]-start-target) + penalty +
                    (2 if 0 < seconds+.28-ends[j] < .8 else 0))
        end = len(words)-1 if slots == 1 and remaining <= capacity else min(possible,key=cost)
        used[shot] += ends[end]-start
        scenes.append({"text":" ".join(words[cursor:end+1]),"shot":shot})
        cursor = end+1
    if cursor != len(words):
        raise ValueError("short")
    return scenes, any(n>length for n,length in zip(used,lengths))


def transcribe(fmt):
    ff(*source("voice",fmt),"-map","0:a:0","-t","91","-ar","16000","-ac","1","speech.wav")
    seconds = duration()
    if seconds < 1 or seconds > 89:
        raise ValueError("duration")
    with wave.open("speech.wav", "rb") as wav:
        samples = np.frombuffer(wav.readframes(wav.getnframes()), dtype="<i2")
        if np.max(np.abs(samples.astype("int32"))) < 100:
            raise ValueError("no-speech")
    spoken = recognize()
    text = " ".join(w[0] for w in spoken if w[0].strip())
    if not text or not any(x.isalnum() for x in text):
        raise ValueError("no-speech")
    if len(text)>2300 or len(text.split())>210:
        raise ValueError("too-long")
    return {"text":text, "duration":round(seconds,2)}


def make_plan():
    params = json.loads(Path("phone.json").read_text(encoding="utf8"))
    if params.get("take"):
        if not re.fullmatch("[0-9a-f]{32}", params["take"]):
            raise ValueError("media")
        for name in ("speech.wav","spoken.json"):
            copyfile(Path(params["take"])/name,name)
    words = params["text"].split()
    if len(words)>210 or len(params["text"])>2300:
        raise ValueError("too-long")
    spoken = json.loads(Path("spoken.json").read_text(encoding="utf8"))
    seconds = duration()
    times = align(words,spoken,seconds)
    lengths = [90 if fmt in IMAGE else inspect(str(i),fmt) for i,fmt in enumerate(params["formats"])]
    scenes, repeats = plan_scenes(words,times,seconds,lengths)
    plan = dict(scenes=scenes,formats=params["formats"],voice=params["voice"],
                music="auto" if params["music"] else None, height=1280)
    Path("plan.json").write_text(json.dumps(plan),encoding="utf8")
    return {"scenes":len(scenes),"repeats":repeats, "duration":round(seconds,1),
            "used":sorted({scene["shot"] for scene in scenes})}


def web_story():
    params = json.loads(Path("phone.json").read_text(encoding="utf8"))
    voice = transcribe(params["voice"])
    words = voice["text"].split()
    if len(words)>160 or len(voice["text"])>2000:
        raise ValueError("too-long")
    seconds = duration()
    spoken = json.loads(Path("spoken.json").read_text(encoding="utf8"))
    lengths = [90 if fmt in IMAGE else inspect(str(i),fmt) for i,fmt in enumerate(params["formats"])]
    scenes, repeats = plan_scenes(words,align(words,spoken,seconds),seconds,lengths)
    return {"scenes":scenes, "repeats":repeats}


if __name__=="__main__":
    parser=argparse.ArgumentParser()
    parser.add_argument("task",choices=["transcribe","prepare","render","probe","web"])
    parser.add_argument("--format",choices=["ogg","wav","webm","mov","mp3","matroska","jpeg_pipe","png_pipe"])
    parser.add_argument("--index",type=int,choices=range(24))
    args=parser.parse_args()
    try:
        job=limit()
        if args.task=="web":
            result=web_story()
        elif args.task=="transcribe":
            result=transcribe("matroska" if args.format=="webm" else args.format)
        elif args.task=="prepare":
            result=make_plan()
        elif args.task=="probe":
            result={"duration":inspect(str(args.index),args.format)}
        else:
            plan=json.loads(Path("plan.json").read_text(encoding="utf8"))
            spoken=json.loads(Path("spoken.json").read_text(encoding="utf8"))
            result=render(plan,spoken)
        print(json.dumps(result))
    except (ValueError,IndexError,KeyError,TypeError,subprocess.SubprocessError,OSError) as err:
        code=str(err).split(":")[0]
        print(json.dumps({"error":code if code in {"short","voice-mismatch","no-speech","duration",
          "too-long","size","whisper","invalid-output"} else "media"}))
        sys.exit(1)
