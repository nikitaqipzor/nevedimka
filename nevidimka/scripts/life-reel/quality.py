"""Bounded frame sampling and final output checks in a private job directory."""
import json
import re
from functools import lru_cache
from pathlib import Path
import subprocess
import numpy as np


@lru_cache(maxsize=24)
def samples(name, fmt):
    # Small luma thumbnails. Reject black leaders, flat, soft or static sections.
    # Prefer the next unused interval in case of ties.
    sample = subprocess.check_output(["ffmpeg","-nostdin","-v","error","-threads","1",
        "-protocol_whitelist","file","-f",fmt,"-i",name,"-an","-t","90",
        "-vf","fps=2,scale=128:72,format=gray","-f","rawvideo","pipe:1"],timeout=35)
    frames = np.frombuffer(sample,dtype="uint8").reshape(-1,72,128).astype("float32")
    return frames


def best_window(name, fmt, length, span, offset):
    frames = samples(name,fmt)
    if len(frames)<2:
        return offset,.5
    contrast = frames.std(axis=(1,2))
    detail = abs(np.diff(frames,axis=2))
    change = abs(np.diff(frames,axis=0,prepend=frames[:1])).mean(axis=(1,2))
    scores = np.minimum(1,detail.mean(axis=(1,2))/7)+np.minimum(1,change/12)
    scores[contrast<8] = -5
    n = min(len(frames),max(1,round(span*2)))
    windows = np.convolve(scores,np.ones(n)/n,mode="valid")
    times = np.arange(len(windows))*.5
    windows -= np.where(times<offset,2.5,0)+abs(times-offset)*.02
    pos = int(windows.argmax())
    mass = detail[pos:pos+n].mean(axis=(0,1))
    center = (np.arange(len(mass)) @ mass)/max(1,mass.sum())/len(mass)
    return max(0,min(length-span,pos*.5)),max(.2,min(.8,center))


def verify(path, height, seconds):
    if Path(path).stat().st_size>20*1024*1024:
        raise ValueError("size")
    raw = subprocess.check_output(["ffprobe","-v","error","-of","json","-show_streams","-show_format",path],timeout=15)
    info = json.loads(raw)
    video, audio = info["streams"]
    if (video["codec_name"]!="h264" or audio["codec_name"]!="aac" or
        video["width"]!=height*9//16 or video["height"]!=height or
        video["r_frame_rate"]!="25/1" or abs(float(info["format"]["duration"])-seconds)>.15
        or abs(float(video["duration"])-float(audio["duration"]))>.15):
        raise ValueError("invalid-output")
    result = subprocess.run(["ffmpeg","-nostdin","-nostats","-v","info","-xerror","-threads","3","-i",path,
        "-map","0:v","-map","0:a","-af","volumedetect","-f","null","-"],
        check=True,timeout=90,stderr=subprocess.PIPE)
    peak = re.search(rb"max_volume: ([-.0-9]+) dB",result.stderr)
    if not peak or not -45 < float(peak[1]) < -.2:
        raise ValueError("invalid-output")
