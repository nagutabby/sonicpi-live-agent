// 下のパネルの高さを、ドラッグで変える
import type { App } from './app.svelte';
import { qs, clamp } from './dom';

export function mountSplitter(app: App) {
  const bot = qs('#bot')!, sp = qs('#split')!, KEY = 'botH';
  const setH = (v: number) => { bot.style.height = clamp(v, 120, innerHeight - 220) + 'px'; };
  try { const v = +localStorage.getItem(KEY)!; if (v) setH(v); } catch { /* 無視 */ }
  sp.onpointerdown = ev => {
    ev.preventDefault(); sp.setPointerCapture(ev.pointerId); sp.classList.add('drag');
    const y0 = ev.clientY, h0 = bot.offsetHeight;
    const mv = (e2: PointerEvent) => setH(h0 + (y0 - e2.clientY));
    const up = () => { sp.removeEventListener('pointermove', mv); sp.removeEventListener('pointerup', up); sp.classList.remove('drag'); try { localStorage.setItem(KEY, String(bot.offsetHeight)); } catch { /* 無視 */ } app.setPlayhead(app.s.cursor); };
    sp.addEventListener('pointermove', mv); sp.addEventListener('pointerup', up);
  };
  sp.ondblclick = () => { bot.style.height = '330px'; try { localStorage.removeItem(KEY); } catch { /* 無視 */ } app.setPlayhead(app.s.cursor); };
}
