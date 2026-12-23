"""Run only in an interpreter with faster-whisper and cached small weights."""
import json
import wave
from pathlib import Path

import numpy as np
from faster_whisper import WhisperModel

model = WhisperModel("small", device="cpu", compute_type="int8", local_files_only=True)
with wave.open("speech.wav", "rb") as wav:
    pcm = np.frombuffer(wav.readframes(wav.getnframes()), dtype="<i2").astype("float32") / 32768
segments, _ = model.transcribe(pcm, language="ru", word_timestamps=True,
                               beam_size=3, condition_on_previous_text=False)
words = [(w.word.strip(), w.start, w.end) for s in segments for w in s.words]
Path("spoken.json").write_text(json.dumps(words), encoding="utf8")
