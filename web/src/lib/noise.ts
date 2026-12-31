// 音色 noise_eq(ホワイトノイズを EQ で削った音)の、画面側の扱い。▶ の音を作るのは scripts/noise_eq.py。
// フィルタの式は、そちらと同じ(RBJ の双2次式 = ブラウザの BiquadFilterNode)。ここでは、周波数の特性(曲線と試聴の音量)を計算する。
import type { Catalog, NoiseBand, NoiseFilter, Voice } from './types';

export const NOISE = 'noise_eq';
export const isNoise = (v: Voice) => v.name === NOISE;

/** noise_eq を選んだ音色に、まだ指定がなければ既定の音を入れた写しを返す。ほかの音色はそのまま。 */
export function withSound(cat: Catalog, voice: Voice, name: string, drum: boolean): Voice {
  const v: Voice = JSON.parse(JSON.stringify({ ...voice, name }));
  if (name !== NOISE) return v;
  const d = JSON.parse(JSON.stringify(cat.noise.defaults[drum ? 'drum' : 'tone'])) as Voice;
  v.bands ??= d.bands; v.eq ??= d.eq;
  if (drum) v.decay ??= d.decay; else if (voice.name !== NOISE) v.cutoff = 130;   // 明るさは全開から始める(帯域で音色を決めるため)
  return v;
}

const SR = 48000;
type Complex = [re: number, im: number];

/** 双2次フィルタ 1 つの、角周波数 w(ラジアン/サンプル)での応答。 */
function biquad(type: string, f0: number, q: number, gain: number, w: number): Complex {
  const w0 = 2 * Math.PI * Math.min(f0, SR * .49) / SR, cos = Math.cos(w0), sin = Math.sin(w0), al = sin / (2 * q), a = 10 ** (gain / 40);
  let b: number[], d: number[] = [1 + al, -2 * cos, 1 - al];
  if (type === 'bandpass') b = [al, 0, -al];
  else if (type === 'lowpass') b = [(1 - cos) / 2, 1 - cos, (1 - cos) / 2];
  else if (type === 'highpass') b = [(1 + cos) / 2, -(1 + cos), (1 + cos) / 2];
  else if (type === 'notch') b = [1, -2 * cos, 1];
  else if (type === 'peak') { b = [1 + al * a, -2 * cos, 1 - al * a]; d = [1 + al / a, -2 * cos, 1 - al / a]; }
  else {   // shelf(傾き S = 1)
    const s = 2 * Math.sqrt(a) * sin / Math.SQRT2, k = type === 'lowshelf' ? 1 : -1;
    b = [a * ((a + 1) - k * (a - 1) * cos + s), k * 2 * a * ((a - 1) - k * (a + 1) * cos), a * ((a + 1) - k * (a - 1) * cos - s)];
    d = [(a + 1) + k * (a - 1) * cos + s, -k * 2 * ((a - 1) + k * (a + 1) * cos), (a + 1) + k * (a - 1) * cos - s];
  }
  const c1 = Math.cos(w), s1 = -Math.sin(w), c2 = Math.cos(2 * w), s2 = -Math.sin(2 * w);
  const nr = b[0]! + b[1]! * c1 + b[2]! * c2, ni = b[1]! * s1 + b[2]! * s2;
  const dr = d[0]! + d[1]! * c1 + d[2]! * c2, di = d[1]! * s1 + d[2]! * s2, m = dr * dr + di * di;
  return [(nr * dr + ni * di) / m, (ni * dr - nr * di) / m];
}

/** 抽出(並列の和)と仕上げ(直列の積)を合わせた、周波数 f(Hz)での大きさ。baseHz = 鳴らす音の周波数(ドラムは null) */
export function magnitude(v: Voice, baseHz: number | null, f: number): number {
  const bands = (v.bands ?? []) as NoiseBand[], eq = (v.eq ?? []) as NoiseFilter[], w = 2 * Math.PI * f / SR;
  let re = bands.length ? 0 : 1, im = 0;
  for (const b of bands) {
    const f0 = b.freq * (baseHz ?? 1);
    if (f0 >= SR * .49) continue;
    const [r, i] = biquad('bandpass', f0, b.q, 0, w), g = 10 ** (b.gain / 20);
    re += r * g; im += i * g;
  }
  for (const x of eq) {
    const [r, i] = biquad(x.type, x.freq, x.q, x.gain, w);
    [re, im] = [re * r - im * i, re * i + im * r];
  }
  return Math.hypot(re, im);
}

const rmsCache = new Map<string, number>();
/** ホワイトノイズを通したあとの大きさ(入力を 1 とした比)。試聴の音量を揃えるのに使う。 */
export function noiseRms(v: Voice, baseHz: number | null): number {
  const key = JSON.stringify([v.bands, v.eq, baseHz]);
  let r = rmsCache.get(key);
  if (r === undefined) {
    const n = 1 << 14, step = SR / 2 / n;   // 約 1.5Hz おき(狭い帯域の山を取りこぼさない)
    let sum = 0;
    for (let i = 0; i < n; i++) sum += magnitude(v, baseHz, (i + .5) * step) ** 2;
    r = Math.sqrt(sum / n);
    if (rmsCache.size > 200) rmsCache.clear();
    rmsCache.set(key, r);
  }
  return r;
}

/** EQ の曲線の SVG の折れ線。横は 20Hz〜20kHz(対数)、縦はいちばん高い所を上端にした 48dB ぶん。 */
export function curve(v: Voice, baseHz: number | null, width: number, height: number): string {
  const freqs = Array.from({ length: width + 1 }, (_, x) => 20 * 1000 ** (x / width));
  const centers = ((v.bands ?? []) as NoiseBand[]).map(b => b.freq * (baseHz ?? 1)).filter(f => f >= 20 && f <= 20000);
  for (const f of centers) freqs.push(f);   // 狭い帯域の山の頂点を通す
  freqs.sort((a, b) => a - b);
  const db = freqs.map(f => 20 * Math.log10(magnitude(v, baseHz, f) + 1e-9)), top = Math.max(...db);
  return freqs.map((f, i) => `${(Math.log(f / 20) / Math.log(1000) * width).toFixed(1)},${(Math.min((top - db[i]!) / 48, 1) * height).toFixed(1)}`).join(' ');
}
