# Original procedural bed: amapiano-style (log drum, shaker, soft keys), 112 BPM. No samples, no third-party audio.
import sys, wave, numpy as np
sr, dur, bpm = 48000, float(sys.argv[2]), 112.0
TR = int(sys.argv[3]) if len(sys.argv) > 3 else 0
beat = 60 / bpm; s16 = beat / 4; n = int(sr * dur); out = np.zeros(n); rng = np.random.default_rng(7)
def add(sig, t, g=1.0):
    i = int(t * sr)
    if i >= n: return
    m = min(len(sig), n - i); out[i:i + m] += sig[:m] * g
def tt(d): return np.arange(int(d * sr)) / sr
f = lambda m: 440 * 2 ** ((m + TR - 69) / 12)
CH = [[53, 57, 60, 64], [55, 59, 62, 64], [57, 60, 64, 67], [52, 55, 60, 64]]  # Fmaj7 G6 Am7 C/E
ROOT = [41, 43, 45, 40]
def pad(notes, d):
    t = tt(d); x = sum(np.sin(2 * np.pi * f(m) * t * (1 + dt)) for m in notes for dt in (-0.002, 0.002))
    env = np.minimum(1, t / 0.6) * np.minimum(1, (d - t) / 0.8)
    return x * env * (1 + 0.15 * np.sin(2 * np.pi * 0.5 * t)) / (2 * len(notes))
def key(notes, d=0.5):
    t = tt(d); x = sum(np.sin(2 * np.pi * f(m + 12) * t) + 0.35 * np.sin(4 * np.pi * f(m + 12) * t) for m in notes)
    return x * np.exp(-t * 7) * np.minimum(1, t / 0.004) / len(notes)
def logdrum(m, d=0.42):
    t = tt(d); fr = f(m) * (1 + 0.9 * np.exp(-t * 38)); ph = 2 * np.pi * np.cumsum(fr) / sr
    return np.tanh(2.6 * np.sin(ph) * np.exp(-t * 6.5)) * np.minimum(1, t / 0.003)
def shaker(g):
    t = tt(0.07); x = rng.standard_normal(len(t)); x = np.diff(x, prepend=0)  # crude high-pass
    return x * np.exp(-t * 60) * g
def kick():
    t = tt(0.22); ph = 2 * np.pi * np.cumsum(48 + 90 * np.exp(-t * 45)) / sr
    return np.sin(ph) * np.exp(-t * 16)
bars = int(dur / (beat * 4)) + 1
for b in range(bars):
    t0 = b * beat * 4; c = (b // 2) % 4
    if b % 2 == 0: add(pad(CH[c], beat * 8 + 0.6), t0, 0.5)
    for q in (6, 14): add(key(CH[c]), t0 + q * s16, 0.32 if b >= 2 else 0.2)
    for i in range(16):
        add(shaker(0.10 if i % 4 == 2 else 0.05), t0 + i * s16 + (0.012 if i % 2 else 0), 1.0 if b >= 1 else 0.5)
    if b >= 3:
        for i, up in ((0, 0), (3, 0), (6, 12), (10, 0), (12, 7), (15, 0)): add(logdrum(ROOT[c] + 12 + up), t0 + i * s16, 0.5)
        for q in range(4): add(kick(), t0 + q * beat, 0.42)
t = np.arange(n) / sr
out *= np.minimum(1, t / 0.4) * np.minimum(1, np.maximum(0, (dur - t) / 1.6))
out = out / np.max(np.abs(out)) * 0.85
with wave.open(sys.argv[1], "wb") as w:
    w.setnchannels(1); w.setsampwidth(2); w.setframerate(sr); w.writeframes((out * 32767).astype(np.int16).tobytes())
