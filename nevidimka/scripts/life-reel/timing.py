"""Local narration and word-level timing. No network transports."""
from difflib import SequenceMatcher
import json
import os
from pathlib import Path
import re
import subprocess
import sys
import wave

HERE = Path(__file__).resolve().parent


def duration():
    with wave.open("speech.wav", "rb") as wav:
        return wav.getnframes() / wav.getframerate()


def align(words, recognized, seconds):
    def normalize(word):
        return re.sub(r"\W", "", word.lower().replace("ё", "е"))

    matcher = SequenceMatcher(None, [normalize(w) for w in words],
                              [normalize(w[0]) for w in recognized], autojunk=False)
    anchors = {a+i: recognized[b+i][1] for a,b,n in matcher.get_matching_blocks() for i in range(n)}
    if len(anchors) < len(words) * .63 or len(recognized) > len(words) * 1.45 + 1:
        raise ValueError("voice-mismatch")
    # Only use the approved copy. Bridge recognition gaps between matched words.
    return interpolate(words, anchors, seconds)


def interpolate(words, anchors, seconds):
    if not anchors:
        raise ValueError("no-speech")
    anchors.setdefault(0, 0.0)
    anchors[len(words)] = seconds
    points = sorted(anchors)
    times = []
    for left, right in zip(points, points[1:]):
        delta = (anchors[right] - anchors[left]) / (right - left)
        for j in range(right-left):
            start = anchors[left] + delta*j
            times.append(max(start, times[-1] + .045 if times else 0))
    if times[-1] >= seconds:
        raise ValueError("no-speech")
    return times


def recognize():
    config = Path(os.environ["LOCALAPPDATA"]) / "Nevidimka" / "whisper-python.txt"
    python = config.read_text(encoding="utf-8-sig").strip() if config.exists() else sys.executable
    try:
        subprocess.run([python, "-I", HERE / "transcribe.py"], check=True, timeout=150)
    except (OSError, subprocess.SubprocessError):
        raise ValueError("whisper") from None
    return json.loads(Path("spoken.json").read_text(encoding="utf8"))


def timing(story, recorded, speaker, recognized=None):
    words = story.split()
    if recorded:
        seconds = duration()
        if seconds >= 90:
            raise ValueError("too-long")
        if recognized is None:
            recognized = recognize()
        return align(words, recognized, seconds), seconds

    Path("story.txt").write_bytes(story.encode("utf8"))
    try:
        subprocess.run(["powershell", "-NoProfile", "-File", HERE/"voice.ps1", speaker], check=True, timeout=45)
    except (OSError, subprocess.SubprocessError):
        raise ValueError("synth") from None
    seconds = duration()
    if seconds > 89:
        raise ValueError("too-long")
    events = [tuple(map(int, line.split())) for line in Path("times.txt").read_text().splitlines()]
    anchors = {}
    for i,m in enumerate(re.finditer(r"\S+", story)):
        # WinRT positions use UTF-16 code units, not Python code points.
        start = len(story[:m.start()].encode("utf-16-le")) // 2
        end = start + len(m.group().encode("utf-16-le")) // 2
        hits = [ms for pos,ms in events if start <= pos < end]
        if hits:
            anchors[i] = hits[0]/1000
    return interpolate(words, anchors, seconds), seconds


def write_captions(words, times, seconds):
    def stamp(t):
        cs = round(100*t)
        return f"0:{cs//6000:02}:{cs//100%60:02}.{cs%100:02}"

    with open("captions.ass", "w", encoding="utf8") as out:
        out.write("""[Script Info]
ScriptType: v4.00+
PlayResX: 720
PlayResY: 1280
ScaledBorderAndShadow: yes
[V4+ Styles]
Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding
Style: Center,Arial,48,&H00FFFFFF,&H00FFFFFF,&H66000000,&H66000000,-1,0,0,0,100,100,0,0,1,2,1.5,5,25,25,0,1
[Events]
Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text
""")
        for i,(word,t) in enumerate(zip(words,times)):
            end = min(times[i+1] if i+1 < len(times) else seconds, t+1.1)
            safe = word.translate(str.maketrans({"\\":"／", "{":"(", "}":")"}))
            size = min(48, 590//max(len(safe),1))
            out.write(f"Dialogue: 0,{stamp(t)},{stamp(end)},Center,,0,0,0,,{{\\fs{size}}}{safe}\n")
