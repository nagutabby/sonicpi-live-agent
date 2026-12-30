/* テンポの点 [拍, BPM] の計算。点の間は直線、同じ拍の 2 点は急な切り替え。
   最初の点より前は曲の BPM、最後の点より後は最後の値。scripts/daw_codegen.py の tempo_warp と同じ決まり */
import type { Project } from './types';

export const MIN_BPM = 40, MAX_BPM = 240;
type Point = [beat: number, bpm: number];

const points = (p: Project): Point[] => p.tempo?.length ? [[p.tempo[0]![0], p.bpm], ...p.tempo] : [];

/** 拍 b で効いている BPM(急な切り替えの拍では、切り替えた後の値) */
export function tempoAt(p: Project, b: number): number {
  const pts = points(p);
  if (!pts.length) return p.bpm;
  const same = pts.filter(x => x[0] === b);
  if (same.length) return same[same.length - 1]![1];
  if (b < pts[0]![0]) return pts[0]![1];
  for (let i = 1; i < pts.length; i++) {
    const [b0, v0] = pts[i - 1]!, [b1, v1] = pts[i]!;
    if (b0 <= b && b <= b1) return v0 + (v1 - v0) * (b - b0) / (b1 - b0);
  }
  return pts[pts.length - 1]![1];
}

/** 曲の頭から拍 b までの秒数 */
export function beatSeconds(p: Project, b: number): number {
  const pts = points(p);
  if (!pts.length) return b * 60 / p.bpm;
  let sec = Math.min(b, pts[0]![0]) * 60 / pts[0]![1];
  for (let i = 1; i < pts.length; i++) {
    const [b0, v0] = pts[i - 1]!, [b1, v1] = pts[i]!, x = Math.min(b, b1);
    if (x <= b0) continue;
    if (v0 === v1) sec += (x - b0) * 60 / v0;
    else { const k = (v1 - v0) / (b1 - b0); sec += 60 / k * Math.log((v0 + k * (x - b0)) / v0); }
  }
  const [last, v] = pts[pts.length - 1]!;
  return sec + Math.max(b - last, 0) * 60 / v;
}

/** beatSeconds の逆: 曲の頭から sec 秒後の拍。増え続ける関数なので、二分して探す */
export function secondsBeat(p: Project, sec: number): number {
  if (!p.tempo?.length) return sec * p.bpm / 60;
  let lo = 0, hi = sec * MAX_BPM / 60;
  for (let i = 0; i < 40; i++) { const mid = (lo + hi) / 2; if (beatSeconds(p, mid) < sec) lo = mid; else hi = mid; }
  return lo;
}
