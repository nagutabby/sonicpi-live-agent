// 曲(work/daw/<名>.json)・stem・カタログの形。詳しくは AGENTS.md の「DAW の使い方」
export type Kind = 'drum' | 'bass' | 'chord' | 'melody' | 'fx';
export type Note = [beat: number, pitch: string, length: number, velocity: number, bend?: number];
export type Hit = [beat: number, velocity: number, length: number];
export type Chord = [root: string, type: string];
/** noise_eq の抽出する帯域(並列)。freq は音程つきなら倍率、ドラムなら Hz。gain は dB */
export interface NoiseBand { freq: number; q: number; gain: number }
/** noise_eq の仕上げの EQ(直列)。freq は Hz */
export interface NoiseFilter { type: string; freq: number; q: number; gain: number }
export interface Voice {
  name: string;
  amp?: number;
  pan?: number;
  cutoff?: number;
  env?: string;
  glide?: number;
  mix?: number;
  params?: Record<string, number>;
  [key: string]: unknown;
}
export interface Track {
  id: string;
  name: string;
  kind: Kind;
  mute?: boolean;
  solo?: boolean;
  color?: string;
  voice: Voice;
  notes?: Note[];
  hits?: Hit[];
  steps?: string;
  targets?: string[];
  [key: string]: unknown;
}
export interface Project {
  name: string;
  bpm: number;
  bars: number;
  meter: number;
  key: { root: string; scale: 'major' | 'minor' };
  prog: (Chord | null)[];
  markers?: { bar: number; name: string }[];
  tempo?: [beat: number, bpm: number][];   // 曲の途中で速さを変える点(点の間は直線)
  tracks: Track[];
  shelf?: Fragment[];   // メロディ採掘で拾った断片(曲には鳴らさない)
}
/** 素材から切り出した 1〜2 小節。音の位置は断片の頭からの拍。from = 素材の何小節目から拾ったか */
export interface Fragment { name: string; from: number; bars: 1 | 2; notes: Note[] }
export interface Stem { id: string; name: string; kind: Kind; voice: Voice; description?: string; source?: string }
export interface Preset { id: string; name: string; project: Project }
export interface Catalog {
  roots: string[];
  chords: Record<string, number[]>;
  samples: string[];
  sample_group: Record<string, string>;
  synths: string[];
  synth_info: Record<string, [string, string]>;
  noise: { name: string; types: Record<string, string>; limits: Record<string, [number, number]>; defaults: Record<'tone' | 'drum', Partial<Voice>>; max_bands: number; max_eq: number };
  fx_info: Record<string, { label: string; desc: string; mix: number; params: Record<string, [string, number, number, number]> }>;
}
/** ドラム・サイドチェインの音を同じ形で扱う: [開始マス, 長さ(マス), ベロシティ or 'X' などの文字] */
export type Block = [cell: number, length: number, value: number | string];
