"""Makes the loud wake up alarm tracks in assets/sounds (not run by the app).

Everything is synthesized here with the Python standard library, so there is nothing to license.
Run: python scripts/build-alarm-sounds.py
Each file is added to src/lib/alarmSounds.ts and to the expo-notifications "sounds" list in app.json.
"""
import array
import math
import os
import random
import wave

SR = 22050
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'assets', 'sounds')
random.seed(7)


def hz(note):
    """MIDI note number to frequency (69 is A, 440 Hz)."""
    return 440.0 * 2 ** ((note - 69) / 12)


class Track:
    def __init__(self, seconds):
        self.buf = [0.0] * int(seconds * SR)

    def add(self, at, samples, gain=1.0):
        i = int(at * SR)
        for k, v in enumerate(samples):
            if i + k >= len(self.buf):
                break
            self.buf[i + k] += v * gain

    def save(self, name, drive=1.6):
        peak = max(abs(v) for v in self.buf) or 1.0
        n = len(self.buf)
        out = array.array('h')
        for i, v in enumerate(self.buf):
            # soft clipping lifts the average loudness without harsh digital clipping
            y = math.tanh(v / peak * drive) / math.tanh(drive)
            t = i / SR
            # a short ramp: starts at 55% and reaches full volume after 6 seconds, so it does not stop your heart
            ramp = min(1.0, 0.55 + 0.45 * t / 6)
            edge = min(1.0, i / 200, (n - 1 - i) / 600)
            out.append(int(y * ramp * edge * 32000))
        with wave.open(os.path.join(OUT, name + '.wav'), 'wb') as w:
            w.setnchannels(1)
            w.setsampwidth(2)
            w.setframerate(SR)
            w.writeframes(out.tobytes())
        rms = math.sqrt(sum(s * s for s in out) / n) / 32768
        print(f'{name}: {n / SR:.1f} s, {n * 2 / 1e6:.2f} MB, loudness (rms) {rms:.2f}')


def env(i, n, attack=0.005, release=0.05):
    a = min(1.0, i / max(1, attack * SR))
    r = min(1.0, (n - i) / max(1, release * SR))
    return a * r


def tone(freq, dur, shape='saw', attack=0.005, release=0.05, decay=0.0, detune=0.0):
    n = int(dur * SR)
    out = []
    voices = [1.0] if not detune else [1.0 - detune, 1.0, 1.0 + detune]
    for i in range(n):
        t = i / SR
        s = 0.0
        for m in voices:
            p = (t * freq * m) % 1.0
            if shape == 'saw':
                s += 2 * p - 1
            elif shape == 'square':
                s += 1.0 if p < 0.5 else -1.0
            else:
                s += math.sin(2 * math.pi * p)
        s /= len(voices)
        out.append(s * env(i, n, attack, release) * (math.exp(-decay * t) if decay else 1.0))
    return out


def lowpass(samples, amount):
    out, y = [], 0.0
    for v in samples:
        y += amount * (v - y)
        out.append(y)
    return out


def kick(power=1.0):
    n = int(0.28 * SR)
    out, phase = [], 0.0
    for i in range(n):
        t = i / SR
        phase += (48 + 130 * math.exp(-t * 28)) / SR
        out.append(math.sin(2 * math.pi * phase) * math.exp(-t * 11) * power)
    return out


def noise_hit(dur, decay, high=True):
    n = int(dur * SR)
    out, prev = [], 0.0
    for i in range(n):
        v = random.uniform(-1, 1)
        s = (v - prev) * 0.7 if high else v
        prev = v
        out.append(s * math.exp(-decay * i / SR))
    return out


def snare():
    body = tone(190, 0.18, 'sine', decay=22)
    hiss = noise_hit(0.18, 20)
    return [0.6 * b + 0.9 * h for b, h in zip(body, hiss)]


def drum(freq, decay=9.0):
    """A big low drum: a falling sine with a slap of noise on top."""
    n = int(0.5 * SR)
    out, phase = [], 0.0
    slap = noise_hit(0.5, 30, high=False)
    for i in range(n):
        t = i / SR
        phase += freq * (1 + 0.6 * math.exp(-t * 25)) / SR
        out.append(math.sin(2 * math.pi * phase) * math.exp(-t * decay) + 0.35 * slap[i])
    return out


def riser(dur, lo, hi):
    n = int(dur * SR)
    out, phase = [], 0.0
    for i in range(n):
        x = i / n
        phase += (lo * (hi / lo) ** x) / SR
        out.append(((phase % 1.0) * 2 - 1) * (0.2 + 0.8 * x) * env(i, n, 0.05, 0.03))
    return out


def morning_drive():
    """Fast, bright dance beat with a climbing lead."""
    bpm = 140
    beat = 60 / bpm
    bars = 16
    t = Track(bars * 4 * beat + 0.4)
    k, sn, hat = kick(), snare(), noise_hit(0.05, 90)
    roots = [45, 41, 48, 43]  # A F C G
    riffs = [[69, 72, 76, 81, 76, 72, 76, 84], [65, 69, 72, 77, 72, 69, 72, 81],
             [72, 76, 79, 84, 79, 76, 79, 88], [67, 71, 74, 79, 74, 71, 74, 83]]
    for bar in range(bars):
        at = bar * 4 * beat
        c = (bar // 1) % 4
        for b in range(4):
            t.add(at + b * beat, k, 1.0)
            t.add(at + (b + 0.5) * beat, hat, 0.45)
            if b in (1, 3):
                t.add(at + b * beat, sn, 0.7)
        for e in range(8):
            t.add(at + e * beat / 2, lowpass(tone(hz(roots[c]), beat / 2 * 0.85, 'saw'), 0.25), 0.75 if e % 2 else 0.4)
        for s in range(16):
            if bar < 2 and s % 2:
                continue
            note = riffs[c][s % 8] + (12 if bar >= 12 and s >= 8 else 0)
            t.add(at + s * beat / 4, tone(hz(note), beat / 4 * 0.9, 'square', decay=7), 0.22 if bar < 4 else 0.34)
    t.save('alarm_wake_drive')


def rave():
    """Four on the floor with big detuned stabs and risers."""
    bpm = 150
    beat = 60 / bpm
    bars = 18
    t = Track(bars * 4 * beat + 0.4)
    k, clap, hat = kick(1.2), noise_hit(0.12, 30), noise_hit(0.08, 45)
    chords = [[57, 60, 64, 69], [57, 60, 64, 69], [53, 57, 60, 65], [55, 59, 62, 67]]
    stabs = {}
    for ci, ch in enumerate(chords):
        parts = [tone(hz(n + 12), beat * 0.42, 'saw', detune=0.007) for n in ch]
        stabs[ci] = [sum(v) / len(ch) for v in zip(*parts)]
    for bar in range(bars):
        at = bar * 4 * beat
        c = bar % 4
        build = bar % 8 == 7
        for b in range(4):
            if not build:
                t.add(at + b * beat, k, 1.1)
            t.add(at + (b + 0.5) * beat, hat, 0.6)
            if b in (1, 3):
                t.add(at + b * beat, clap, 0.75)
            t.add(at + (b + 0.5) * beat, stabs[c], 1.0)
            t.add(at + (b + 0.5) * beat, tone(hz(chords[c][0] - 12), beat * 0.45, 'square'), 0.35)
        if bar % 4 == 2:
            t.add(at + 3.5 * beat, stabs[c], 0.9)
        if build:
            t.add(at, riser(4 * beat, 200, 1800), 0.55)
            for s in range(16):
                t.add(at + s * beat / 4, snare(), 0.2 + s * 0.04)
    t.save('alarm_wake_rave', drive=2.0)


def power_rock():
    """Distorted power chords over a driving rock beat."""
    bpm = 132
    beat = 60 / bpm
    bars = 15
    t = Track(bars * 4 * beat + 0.4)
    k, sn, hat, crash = kick(1.1), snare(), noise_hit(0.09, 40), noise_hit(1.4, 3.2)
    riff = [40, 40, 43, 45]  # E E G A
    cache = {}

    def chord(root, dur, muted):
        key = (root, dur, muted)
        if key not in cache:
            parts = [tone(hz(root + i), dur, 'saw', detune=0.005, release=0.03, decay=11 if muted else 0.8) for i in (0, 7, 12)]
            mix = [math.tanh(2.8 * sum(v)) for v in zip(*parts)]
            cache[key] = lowpass(mix, 0.5)
        return cache[key]

    for bar in range(bars):
        at = bar * 4 * beat
        root = riff[bar % 4]
        if bar % 4 == 0:
            t.add(at, crash, 0.5)
        for e in range(8):
            accent = e in (0, 3, 6)
            t.add(at + e * beat / 2, chord(root + (5 if bar % 4 == 3 and e >= 6 else 0), round(beat / 2 * (1.0 if accent else 0.7), 4), not accent), 0.55 if accent else 0.4)
            t.add(at + e * beat / 2, hat, 0.35)
        for b in (0, 2, 2.5):
            t.add(at + b * beat, k, 1.0)
        for b in (1, 3):
            t.add(at + b * beat, sn, 0.95)
        if bar >= 4:
            for s, note in enumerate([64, 67, 69, 71] if bar % 2 == 0 else [74, 71, 69, 67]):
                t.add(at + s * beat, tone(hz(note + (12 if bar >= 8 else 0)), beat * 0.9, 'square', detune=0.006), 0.2)
    t.save('alarm_wake_rock')


def battle():
    """Heavy war drums with a rising brass call."""
    bpm = 120
    beat = 60 / bpm
    bars = 14
    t = Track(bars * 4 * beat + 0.6)
    low, mid, high = drum(55, 7), drum(82, 10), drum(130, 16)
    calls = [[50, 57, 62], [50, 57, 65], [46, 53, 62], [48, 55, 64]]
    for bar in range(bars):
        at = bar * 4 * beat
        for step, d, g in [(0, low, 1.2), (0.75, mid, 0.6), (1, low, 0.9), (1.5, high, 0.6), (2, low, 1.2), (2.5, mid, 0.7), (2.75, mid, 0.7), (3, low, 1.0), (3.25, high, 0.5), (3.5, high, 0.65), (3.75, high, 0.8)]:
            t.add(at + step * beat, d, g)
        ch = calls[bar % 4]
        for start, length, lift in [(0, 0.7, 0), (0.75, 0.2, 0), (1, 0.95, 0), (2, 1.9, 12 if bar >= 6 else 0)]:
            for n in ch:
                t.add(at + start * beat, lowpass(tone(hz(n + 12 + lift), length * beat, 'saw', attack=0.03, detune=0.008), 0.35), 0.3)
        if bar >= 4:
            for s in range(8):
                t.add(at + s * beat / 2, tone(hz(ch[s % 3] + 24), beat * 0.35, 'square', decay=5), 0.13)
    t.save('alarm_wake_battle')


def emergency():
    """The nuclear option: a klaxon, then rapid beeps. No music, just get up."""
    t = Track(28)
    at = 0.0
    while at < 27:
        for j in range(4):
            horn = [math.tanh(2.5 * (a + b)) for a, b in zip(tone(466, 0.42, 'saw', detune=0.01), tone(622, 0.42, 'square'))]
            t.add(at + j * 0.55, horn, 0.8)
        at += 2.3
        for j in range(12):
            t.add(at + j * 0.13, tone(1760 if j % 2 == 0 else 2217, 0.09, 'square', release=0.01), 0.75)
        at += 1.75
        t.add(at, riser(0.8, 400, 2400), 0.7)
        at += 0.95
    t.save('alarm_wake_emergency')


if __name__ == '__main__':
    morning_drive()
    rave()
    power_rock()
    battle()
    emergency()
