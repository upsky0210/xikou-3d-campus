# 依 sounds.json（演練放聲音的影片時間）合成音軌：警報（兩個音交替）、地鳴（低沉雜音）、叮咚
import json, sys, wave, struct, math, random
src, out = sys.argv[1], sys.argv[2]
d = json.load(open(src, encoding='utf-8'))
SR = 44100
N = int(d['frames'] / 30 * SR) + SR
buf = [0.0] * N
def add(i, v):
    if 0 <= i < N: buf[i] += v
snd = d['snd']
# 地鳴的 buffer 有時記不到：警報後 1.2 秒開始、11 秒（跟 drill.js 一樣）
if not any(e['kind'] == 'buffer' for e in snd):
    snd += [{'t': e['t'] + 1.2, 'kind': 'buffer', 'd': 11} for e in snd if e['kind'] == 'square']
for k, e in enumerate(snd):
    t0 = int(e['t'] * SR)
    if e['kind'] == 'square':                       # 警報 3 秒：960／770 Hz 每 0.5 秒交替
        sec = 3.0
        for i in range(int(sec * SR)):
            t = i / SR; f = 960 if int(t * 2) % 2 == 0 else 770
            env = min(1, t / 0.05, (sec - t) / 0.1)
            add(t0 + i, 0.4 * env * (1 if math.sin(2 * math.pi * f * t) >= 0 else -1))
    elif e['kind'] == 'buffer':                     # 地鳴：低通雜音（到 bufstop 或 buffer 結束）
        sec = e.get('d') or 11
        for e2 in snd[k + 1:]:
            if e2['kind'] == 'bufstop': sec = min(sec, e2['t'] - e['t'] + 0.3); break
        last = 0.0; lp = 0.0; a = 1 - math.exp(-2 * math.pi * 140 / SR)
        for i in range(int(sec * SR)):
            t = i / SR
            last = last * 0.985 + (random.random() * 2 - 1) * 0.15
            lp += a * (last - lp)
            env = min(1, t / 1.5, max(0, (sec - t) / 2.5))
            add(t0 + i, 1.4 * lp * env)
    elif e['kind'] == 'sine' and e.get('f'):        # 叮咚的一個音
        f = e['f']
        for i in range(int(0.45 * SR)):
            t = i / SR
            env = min(1, t / 0.02) * math.exp(-t * 9)
            add(t0 + i, 0.55 * env * math.sin(2 * math.pi * f * t))
peak = max(1e-6, max(abs(x) for x in buf))
g = min(1, 0.9 / peak)
with wave.open(out, 'wb') as w:
    w.setnchannels(1); w.setsampwidth(2); w.setframerate(SR)
    w.writeframes(b''.join(struct.pack('<h', int(max(-1, min(1, x * g)) * 32000)) for x in buf))
print('audio', out, len(snd), 'events')
