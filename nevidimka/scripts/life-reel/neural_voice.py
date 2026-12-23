"""Optional local Piper synthesis. The caller supplies trusted voices with duration outputs."""
import numpy as np


def phrase(voice, text, pace=1., pronunciation=(), noise=.47, variation=.29):
    """Return audio and word starts, in samples. Keep the approved text separate."""
    from piper_tts import SynthesisConfig
    lines = voice.phonemize(text)
    if len(lines) != 1:
        raise ValueError("one clause per take")
    phones = "".join(lines[0])
    for before, after in pronunciation:
        phones = phones.replace(before, after)
    ids = voice.phonemes_to_ids(list(phones))
    cfg = SynthesisConfig(length_scale=pace, noise_scale=noise, noise_w_scale=variation)
    audio, widths = voice.phoneme_ids_to_audio(ids, cfg, include_alignments=True)
    if widths is None or len(widths) != len(ids) or sum(widths) != len(audio):
        raise ValueError("voice needs phoneme durations")
    # Count encoded IDs, including the initial silence token and inter-phoneme padding.
    # Some symbols span several IDs, so character offsets are insufficient.
    starts = [0]
    for i, ph in enumerate(phones):
        if ph == " ":
            boundary = len(voice.phonemes_to_ids(list(phones[:i+1]))) - 1
            starts.append(int(widths[:boundary].sum()))
    active = np.flatnonzero(abs(audio) > .014*max(abs(audio)))
    if not len(active):
        raise ValueError("silent take")
    rate = voice.config.sample_rate
    left = max(0, active[0]-int(.03*rate))
    right = min(len(audio), active[-1]+int(.065*rate))
    starts[0] = int(active[0])
    return audio[left:right], np.maximum(0, np.array(starts)-left), rate

