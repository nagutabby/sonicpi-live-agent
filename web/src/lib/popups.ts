// 画面に重ねて出すもの(ポップアップ .pop / 選択画面 .spop / 編集画面 .ov)。body に置き、閉じるときは必ずここを通す。
import { flushSync, mount, unmount, type Component } from 'svelte';

type Kind = 'pop' | 'spop' | 'ov';
const open: { kind: Kind; close: () => void }[] = [];

/** component を body に置く。component は close を受け取る。cleanup = 閉じるときの後始末 */
export function openLayer<P extends Record<string, any>>(kind: Kind, component: Component<P>, props: Omit<P, 'close'>, cleanup?: () => void) {
  let done = false;
  const entry = { kind, close: () => {
    if (done) return; done = true;
    open.splice(open.indexOf(entry), 1); cleanup?.(); unmount(view);
  } };
  const view = mount(component, { target: document.body, props: { ...props, close: entry.close } as unknown as P });
  open.push(entry); flushSync();
  return entry.close;
}
const closeAll = (kind: Kind) => open.filter(x => x.kind === kind).forEach(x => x.close());
export const closePop = () => closeAll('pop');
export const closeSoundPop = () => closeAll('spop');
export const hasDialog = () => open.some(x => x.kind === 'ov');
export const closeTopDialog = () => [...open].reverse().find(x => x.kind === 'ov')?.close();

document.addEventListener('pointerdown', e => { const el = e.target as Element; if (!el.closest('.pop') && !el.closest('.cb')) closePop(); });

/** .spop は、外(開いたボタン以外)を押したら閉じる */
export function openPicker<P extends Record<string, any>>(component: Component<P>, props: Omit<P, 'close'>, anchor: Element) {
  const away = (ev: Event) => { const el = ev.target as Element; if (!el.closest('.spop') && el !== anchor) close(); };
  const close = openLayer('spop', component, props, () => document.removeEventListener('pointerdown', away));
  setTimeout(() => document.addEventListener('pointerdown', away), 0);
  return close;
}
