// 画面に依存しない値と計算(音名・コード・ステップ・音量)
import { clamp } from './dom';
import type { Block, Chord, Kind, Project, Track } from './types';

export const CELLS_PER_BEAT = 4;
export const MAX_BARS = 128;   // daw_codegen.MAX_BARS と同じ
export const VEL_STEP = 10, VEL_MIN = 10, VEL_MAX = 120;   // ベロシティは 10 刻み(10 20 … 120)
export const quantVel = (v: number) => clamp(Math.round(v / VEL_STEP) * VEL_STEP, VEL_MIN, VEL_MAX);
export const velOpacity = (vel: number) => .3 + .7 * vel / 120;
export const ampOf = (t: { voice: { amp?: number } }, vel: number) => (t.voice.amp ?? 1) * vel / 60;   // 最終の amp = トラックの amp × ベロシティ ÷ 60(daw_codegen.note_amp と同じ)

// フェーダーは dB 目盛り。保存する値は amp(倍率)のまま
export const DB_MIN = -48, DB_MAX = 20 * Math.log10(32);
export const toDb = (a: number) => a > 0 ? Math.max(DB_MIN, Math.min(DB_MAX, 20 * Math.log10(a))) : DB_MIN;
export const fromDb = (d: number) => d <= DB_MIN ? 0 : Math.round(Math.min(32, 10 ** (d / 20)) * 1000) / 1000;
export const dbText = (a: number) => a > 0 ? (a > 1 ? '+' : '') + (20 * Math.log10(a)).toFixed(1) + ' dB' : '-∞ dB';

export const KIND: Record<Kind, [string, string]> = { drum: ['ドラム', '#ff8f6b'], bass: ['ベース', '#ff6b9d'], chord: ['コード', '#ffd166'], melody: ['メロディ', '#5ec4ff'], fx: ['エフェクト', '#b48cff'] };
export const colorOf = (t: Track) => t.color || KIND[t.kind][1];
// 鳴るかどうか(daw_codegen.audible と同じ)。ソロがあればソロだけが鳴り(ミュートより優先)、エフェクトはソロに関係しない
export const isAudible = (P: Project, t: Track) => t.kind !== 'fx' && P.tracks.some(x => x.solo) ? !!t.solo : !t.mute;
export const SUF: Record<string, string> = { major: '', minor: 'm', major7: 'maj7', minor7: 'm7', dom7: '7', sus2: 'sus2', sus4: 'sus4', diminished: 'dim', m9: 'm9', major9: 'maj9', add9: 'add9' };
export const TYPE_LABEL: Record<string, string> = { major: 'メジャー', minor: 'マイナー', major7: 'maj7', minor7: 'm7', dom7: '7', sus2: 'sus2', sus4: 'sus4', diminished: 'dim', m9: 'm9', major9: 'maj9', add9: 'add9' };
export const PCN: Record<string, string> = { c: 'C', cs: 'C#', d: 'D', eb: 'Eb', e: 'E', f: 'F', fs: 'F#', g: 'G', ab: 'Ab', a: 'A', bb: 'Bb', b: 'B' };
export const SCALES: Record<string, number[]> = { major: [0, 2, 4, 5, 7, 9, 11], minor: [0, 2, 3, 5, 7, 8, 10] };
export const chordName = (c: Chord | null | undefined) => c ? PCN[c[0]]! + SUF[c[1]]! : '';   // null = コードなし(空の小節)

export const NAMES = ['c', 'cs', 'd', 'eb', 'e', 'f', 'fs', 'g', 'ab', 'a', 'bb', 'b'];
export const LO = 24, HI = 96, RH = 14;   // ピアノロールの範囲(C1〜C7)と 1 行の高さ
export const midi = (n: string) => {
  const m = /^([a-g])([sb]?)(-?\d)$/.exec(n)!;
  return ({ c: 0, d: 2, e: 4, f: 5, g: 7, a: 9, b: 11 } as Record<string, number>)[m[1]!]! + ({ '': 0, s: 1, b: -1 } as Record<string, number>)[m[2]!]! + 12 * (+m[3]! + 1);
};
export const noteName = (m: number) => NAMES[m % 12]! + (Math.floor(m / 12) - 1);

// サイドチェインの steps は「X」+ 続く「-」が 1 つ
export const stepNotes = (steps: string) => {
  const out: Block[] = [];
  for (let i = 0; i < steps.length; i++) if (steps[i] !== '.' && steps[i] !== '-') { let l = 1; while (steps[i + l] === '-') l++; out.push([i, l, steps[i]!]); i += l - 1; }
  return out;
};
export const stepsOf = (notes: Block[], n: number) => {
  const a: string[] = Array(n).fill('.');
  for (const [i, l, c] of notes) { a[i] = String(c || 'X'); for (let k = 1; k < l; k++) a[i + k] = '-'; }
  return a.join('');
};
