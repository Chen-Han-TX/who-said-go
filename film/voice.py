"""Reads lines.json aloud. Each try is checked by a speech recogniser, which also says when each caption starts.
Usage: voice.py [keys...]   (needs mlx-audio, soundfile, faster-whisper). Voice: Aiden, Qwen3-TTS, Apache-2.0."""
import json, os, pathlib, re, sys
import numpy as np, soundfile as sf, mlx.core as mx
from mlx_audio.tts.utils import load_model
from faster_whisper import WhisperModel
here = pathlib.Path(__file__).parent; out, only = here / "voice", sys.argv[1:]; (out / "tries").mkdir(parents=True, exist_ok=True)
m = load_model("mlx-community/Qwen3-TTS-12Hz-1.7B-CustomVoice-bf16"); w = WhisperModel("small.en", compute_type="int8")
HOW = "Calm, clear and plain, like showing a colleague something that matters. Clear words, unhurried, no selling."
tj = out / "times.json"; times = json.loads(tj.read_text()) if tj.exists() else {}
NUM = {"950": "ninehundredandfifty", "150": "onehundredandfifty", "120": "onehundredandtwenty", "152": "onehundredandfiftytwo", "2": "two", "4": "four", "1": "one", "16": "sixteen", "mekko": "meko", "mecco": "meko", "mika": "meko", "miko": "meko", "mecho": "meko", "mako": "meko", "meco": "meko", "maco": "meko"}
def norm(s): return "".join(NUM.get(x, x) for x in re.findall(r"[a-z0-9]+", re.sub(r"\$(\d+)", r"\1 dollars", s.lower()).replace("'", "")))
def close(a, b):  # letters that differ
    d = list(range(len(b) + 1))
    for i, x in enumerate(a, 1):
        p, d[0] = d[0], i
        for j, y in enumerate(b, 1): p, d[j] = d[j], min(d[j] + 1, d[j - 1] + 1, p + (x != y))
    return d[-1]
for row in json.loads((here / "lines.json").read_text()):
    key, spoken = row[0], (row[2] if len(row) > 2 else row[1])
    if only and key not in only: continue
    tries, want = [], norm(" ".join(spoken))
    for seed in range(int(os.environ.get("FROM", 0)), int(os.environ.get("FROM", 0)) + 6):
        mx.random.seed(700 + seed); r = list(m.generate_custom_voice(text=" ".join(spoken), speaker="Aiden", language="English", instruct=HOW))
        a = np.concatenate([np.array(x.audio).reshape(-1) for x in r]); rate = r[0].sample_rate
        loud = np.flatnonzero(np.abs(a) > .012 * np.abs(a).max()); a = a[max(0, loud[0] - rate // 25): loud[-1] + rate // 3].copy()
        f = rate // 30; a[-f:] *= np.linspace(1, 0, f); a = np.clip(a * (.13 / float(np.sqrt(np.mean(a ** 2)))), -.97, .97)
        n = int(len(a) * 16000 / rate); b = np.interp(np.arange(n) * rate / 16000, np.arange(len(a)), a).astype("float32")
        words = [x for s in w.transcribe(b, language="en", word_timestamps=True, initial_prompt="Maya, Meko, Claude, Codex, Yugabyte, Postgres, SQL.")[0] for x in s.words]
        miss = close(norm(" ".join(x.word for x in words)), want); k = rate // 50; level = np.sqrt(np.convolve(a ** 2, np.ones(k) / k, "same"))
        at, seen, need = [0.0], 0, len(norm(spoken[0]))
        for x in words:  # each caption starts in the pause before its first word
            if len(at) < len(spoken) and seen >= need - 1:
                lo, hi = int(max(0, x.start - .5) * rate), int((x.start + .2) * rate); at.append(round((lo + int(np.argmin(level[lo:hi]))) / rate, 2)); need += len(norm(spoken[len(at) - 1]))
            seen += len(norm(x.word))
        tries.append((miss + 9 * (len(at) != len(spoken)), len(a) / rate, seed, at, " ".join(x.word.strip() for x in words))); sf.write(out / "tries" / f"{key}-{seed}.wav", a, rate)
        print("  try", key, tries[-1], flush=True)
        if sum(t[0] <= 2 for t in tries) >= int(os.environ.get("TRIES", 2)): break
    good = [t for t in tries if t[0] <= min(x[0] for x in tries) + 1]; mid = sorted(good, key=lambda t: t[1])[len(good) // 2]
    (out / f"{key}.wav").write_bytes((out / "tries" / f"{key}-{mid[2]}.wav").read_bytes()); times[key] = {"s": round(mid[1], 2), "at": mid[3], "seed": mid[2]}
    print(key, times[key], flush=True); tj.write_text(json.dumps(times, indent=1))
print(round(sum(t["s"] for t in times.values()), 1), "s in all")
