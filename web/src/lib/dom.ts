// DOM の小さな補助
export const qs = <T extends HTMLElement = HTMLElement>(s: string) => document.querySelector<T>(s);
export const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
export const textInput = (el: any): boolean => el.tagName === 'TEXTAREA' || el.tagName === 'SELECT' || (el.tagName === 'INPUT' && !['range', 'checkbox', 'color'].includes(el.type));
export const inField = (el: any): boolean => /INPUT|SELECT|TEXTAREA/.test(el?.tagName || '');

/** 押してから離すまで、window でポインタの動きを追う(要素が作り直されても途切れない) */
export function track(move: (e: PointerEvent) => void, up: (e: PointerEvent) => void) {
  const end = (e: PointerEvent) => { removeEventListener('pointermove', move); removeEventListener('pointerup', end); up(e); };
  addEventListener('pointermove', move); addEventListener('pointerup', end);
}
