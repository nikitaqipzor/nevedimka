"""Render a validated studio plan in its own working directory."""
import json
import math
from itertools import accumulate
from pathlib import Path
import subprocess
import sys
from time import monotonic
from quality import verify
from director import select_takes, musical_cut
from limits import limit, peak

from soundtrack import music
from score import closing_break, score
from timing import timing, write_captions

FPS = 25
IMAGE = {"jpeg_pipe", "png_pipe", "webp_pipe"}


def source(name, fmt):
    return ["-protocol_whitelist", "file", "-f", fmt, "-i", name]


def ff(*args):
    subprocess.run(["ffmpeg","-nostdin","-loglevel","error","-y",*args],
                   check=True, timeout=150)


def inspect(name, fmt):
    raw = subprocess.check_output(["ffprobe", "-v", "error", "-select_streams", "v:0",
        "-show_entries", "stream=width,height:format=duration", "-of", "json",
        *source(name,fmt)], timeout=10)
    data = json.loads(raw)
    if not data.get("streams"):
        raise ValueError("media")
    video = data["streams"][0]
    if not 0 < video["width"]*video["height"] <= (40000000 if fmt in IMAGE else 10000000):
        raise ValueError("media")
    if max(video["width"],video["height"]) > 10000:
        raise ValueError("media")
    length = float(data["format"].get("duration",0))
    if fmt not in IMAGE and not .1 <= length <= 90:
        raise ValueError("media")
    return length


def shots(scenes, times, seconds, beat=None):
    # A cut is locked to the first word in the corresponding line.
    starts, index = [], 0
    for scene in scenes:
        start = musical_cut(times[index],beat,FPS) if starts else 0
        if starts and start <= starts[-1][0]:
            start = round(times[index]*FPS)
        if starts and start <= starts[-1][0]:
            raise ValueError("no-speech")
        starts.append((start,scene["shot"]))
        index += len(scene["text"].split())
    for i,(start,shot) in enumerate(starts):
        end = starts[i+1][0] if i+1 < len(starts) else math.ceil(seconds*FPS)
        yield shot, end - start


def render(plan, recognized=None, *, graphics=False):
    started = monotonic()
    scenes = plan["scenes"]
    height = plan.get("height",1280)
    width = height*9//16
    lengths = []
    for i,fmt in enumerate(plan["formats"]):
        try:
            lengths.append(inspect(str(i),fmt))
        except (ValueError, KeyError, subprocess.SubprocessError):
            raise ValueError("media:"+str(next((j+1 for j,s in enumerate(scenes) if s["shot"]==i),0))) from None
    story = " ".join(s["text"] for s in scenes)
    if plan["voice"] and recognized is None:
        ff(*source("voice", plan["voice"]), "-map", "0:a:0", "-t", "91",
           "-ar","16000","-ac","1","speech.wav")
    times, speech = timing(story, bool(plan["voice"]), plan.get("speaker","Pavel"), recognized)
    seconds = speech + .28
    delay=plan.get("delay",0)/1000
    write_captions(story.split(),[max(0,t+delay) for t in times],speech+max(0,delay))
    Path("phase").write_text("editing")
    editing = monotonic()
    cmd,filters,concat = [],[],[]
    auto_score = plan["music"] == "auto" and seconds >= 12
    beat = seconds/(4*round(seconds*103/240)) if auto_score else plan.get("beat")
    clips = list(shots(scenes,times,seconds,beat))
    edits = select_takes(scenes,clips,plan["formats"],lengths,FPS)
    Path("cuts.json").write_text(json.dumps([
        dict(shot=k,frames=frames,**edit) for (k,frames),edit in zip(clips,edits)
    ]), encoding="utf8")
    for i,(shot,frames) in enumerate(clips):
        fmt = plan["formats"][shot]
        length = lengths[shot]
        duration = frames/FPS
        scene = scenes[i]
        focus = edits[i]["focus"]
        cmd += ["-threads","1"]
        if fmt not in IMAGE:
            if length <= 0:
                raise ValueError("media")
            offset = edits[i]["start"]
            available = min(length,scene.get("end",length))-offset
            if available<.1 or duration-available>.65:
                raise ValueError("short:"+str(i+1))
            cmd += ["-ss", f"{offset:.3f}", "-t", f"{min(available,duration+.2):.3f}"]
        cmd += source(str(shot),fmt)
        w,h=(width*2,height*2) if fmt in IMAGE else (width,height)
        zoom_factor = max(1,min(1.6,scene.get("zoom",1))) if plan.get("editorial") else 1
        top = max(0,min(1,scene.get("vertical",.5))) if plan.get("editorial") else .5
        scaled_w,scaled_h=round(w*zoom_factor/2)*2,round(h*zoom_factor/2)*2
        scale = f"scale={scaled_w}:{scaled_h}:force_original_aspect_ratio=increase,crop={w}:{h}:(iw-ow)*{focus}:(ih-oh)*{top},setsar=1"
        if fmt in IMAGE:
            # Oversample for smooth subpixel movement on stills.
            zoom = f"1.01+0.085*on/{frames}" if i%2 == 0 else f"1.13-0.085*on/{frames}"
            effect = f"zoompan=z='{zoom}':x='iw/2-iw/zoom/2':y='ih/2-ih/zoom/2':d={frames}:s={width}x{height}:fps={FPS}"
        else:
            effect = f"fps={FPS},tpad=stop_mode=clone:stop_duration={duration:.3f}"
            if plan.get("editorial"):
                gamma = 1 + max(0,min(.30,(103-edits[i].get("luma",103))*.0045))
                effect += f",eq=gamma={gamma:.3f}:saturation=1.08:contrast=1.035"
        filters.append(f"[{i}:v:0]{scale},{effect},trim=end_frame={frames},setpts=N/({FPS}*TB),setsar=1,format=yuv420p[v{i}]")
        concat.append(f"[v{i}]")
    n = len(clips)
    overlay = ",ass=graphics.ass" if graphics else ""
    filters.append("".join(concat)+f"concat=n={n}:v=1:a=0,ass=captions.ass{overlay}[v]")
    cmd += ["-i","speech.wav"]
    # Leave additional codec headroom for percussive recorded speech.
    peak_target = -4.5 if plan["voice"] else -2
    stereo = auto_score or plan.get("editorial")
    center = ",pan=stereo|c0=c0|c1=c0" if stereo else ""
    filters.append(f"[{n}:a]loudnorm=I=-16:TP={peak_target}:LRA=9,aresample=48000{center},apad=pad_dur=0.28[voice]")
    mix = "[voice]"
    if plan["music"]:
        if plan["music"] == "auto":
            if auto_score:
                starts = [n/FPS for n in accumulate((n for _, n in clips[:-1]), initial=0)]
                score(seconds, "music.wav", breaks=closing_break(seconds, starts[-1]), accents=starts)
            else:
                music(seconds)
            cmd += ["-i","music.wav"]
        else:
            cmd += ["-stream_loop","-1",*source("music",plan["music"])]
        bed_lufs = -23 if stereo else -29
        filters.append(f"[{n+1}:a]atrim=duration={seconds},loudnorm=I={bed_lufs}:TP=-9:LRA=8,"
                       f"aresample=48000,afade=t=out:st={max(0,seconds-1.25)}:d=1.25[bed]")
        filters.append("[voice]asplit=2[narration][key]")
        filters.append("[bed][key]sidechaincompress=threshold=0.06:ratio=3:attack=15:release=300[duck]")
        mix = "[narration][duck]amix=inputs=2:duration=first:normalize=0,"
    filters.append(mix+"alimiter=limit=0.64:level=0:latency=1[a]")
    audio_rate=160 if stereo else 112
    rate = min(4200,int(149000/seconds)-audio_rate-16)
    ff(*cmd, "-filter_complex_threads","4","-filter_complex",";".join(filters),
       "-map","[v]","-map","[a]","-map_metadata","-1","-c:v","libx264","-threads","6",
       "-crf","19","-maxrate",f"{rate}k","-bufsize",f"{2*rate}k","-preset","veryfast",
       "-pix_fmt","yuv420p","-r",str(FPS),"-c:a","aac","-ar","48000","-b:a",f"{audio_rate}k",
       "-t",f"{math.ceil(seconds*FPS)/FPS:.3f}","-movflags","+faststart","result.mp4")
    Path("phase").write_text("checking")
    checking = monotonic()
    verify("result.mp4",height,seconds)
    return dict(speech=editing-started,editing=checking-editing,checking=monotonic()-checking,seconds=seconds)


if __name__ == "__main__":
    try:
        handle = limit()
        metrics = render(json.loads(Path("plan.json").read_text(encoding="utf8")))
        metrics["peakBytes"] = peak(handle)
        metrics["diskBytes"] = sum(f.stat().st_size for f in Path(".").iterdir() if f.is_file())
        Path("metrics.json").write_text(json.dumps(metrics))
    except ValueError as error:
        print(str(error) if str(error).split(":")[0] in {"synth","media","short","invalid-output","voice-mismatch","no-speech","too-long","whisper","size"} else "media")
        sys.exit(1)
    except (OSError, subprocess.SubprocessError, KeyError):
        print("render")
        sys.exit(1)
