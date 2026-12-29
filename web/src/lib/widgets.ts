// 複数の部品で使う小さな計算
import type { App } from './app.svelte';
import { VEL_STEP } from './music';
import type { Voice } from './types';

export const edgeW = (w: number) => Math.min(14, w * .4);   // 音の右端の、長さを変えるつかみしろ(px)

/* 音の上のスクロールは、ふつうは画面の移動。⌥ を押しているときだけベロシティを変える。トラックパッドは細かい信号が続くので、40px 分ためて 1 段 */
let wheelAcc = 0;
export function velWheel(ev: WheelEvent) {
  if (!ev.altKey || ev.ctrlKey || ev.metaKey) return 0;
  ev.preventDefault(); wheelAcc += ev.deltaY;
  if (Math.abs(wheelAcc) < 40) return 0;
  const d = wheelAcc < 0 ? VEL_STEP : -VEL_STEP; wheelAcc = 0; return d;
}

export const fxVoice = (app: App, name: string): Voice => {
  const d = app.s.cat.fx_info[name]!;
  return { name, mix: d.mix, params: Object.fromEntries(Object.entries(d.params).map(([k, q]) => [k, q[3]])) };
};
