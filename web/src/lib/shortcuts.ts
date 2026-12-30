// 画面全体の操作: キー(道具・再生・元に戻す・コピー)、D の削除、ピンチの拡大
import type { App } from './app.svelte';
import { clamp, textInput } from './dom';
import { copyBars, pasteBars, toStart } from './edits';
import { closePop, closeTopDialog, hasDialog } from './popups';

// キーをその欄に任せるか: 文字を打っている欄と、スライダーの矢印キーだけ。ほかは、ショートカットが受ける
const busy = (e: any) => textInput(e.target) || (e.target.type === 'range' && /^(Arrow|Home|End|Page)/.test(e.key));
const dialog = hasDialog;   // 重ねて出ている画面(開いている間、後ろは操作しない)

function keys(app: App) {
  const S = app.s, mods = (e: KeyboardEvent) => e.metaKey || e.ctrlKey || e.altKey;
  document.addEventListener('keydown', e => {   // E / F: 下のエディタの出し入れ
    if ((e.key.toLowerCase() === 'f' || e.key.toLowerCase() === 'e') && !mods(e) && !dialog() && !busy(e)) app.setFs(!S.fs);
  });
  document.addEventListener('keydown', e => {   // T 道具の切り替え / C サイクル / Return 先頭へ
    if (mods(e) || dialog() || busy(e)) return;
    const k = e.key.toLowerCase();
    if (k === 't') app.setTool(S.tool === 'select' ? 'pencil' : 'select');
    else if (k === 'c') app.setLoop(!S.loop);
    else if (k === 'enter' && (e.target === document.body || (e.target as HTMLInputElement).type === 'range')) toStart(app);
  });
  document.addEventListener('keydown', e => {
    if (dialog()) {   // Esc は、入力欄にいても閉じる(日本語の変換の取り消しは除く)
      if (e.key === 'Escape' && !e.isComposing) closeTopDialog();
      return;
    }
    if (busy(e)) return;
    if (e.key === 'Escape') { closePop(); S.menu = false; S.bsel.bars.clear(); S.nsel.clear(); app.clearLaneSel(); return; }
    if ((e.metaKey || e.ctrlKey) && !e.altKey && (e.key.toLowerCase() === 'z' || e.key.toLowerCase() === 'y')) { e.preventDefault(); (e.key.toLowerCase() === 'y' || e.shiftKey) ? app.redo() : app.undo(); return; }
    if (app.keys.lanes?.(e) || app.keys.roll?.(e)) return;
    if ((e.metaKey || e.ctrlKey) && (e.key === 'c' || e.key === 'v')) { if (e.key === 'c' ? copyBars(app) : (pasteBars(app), true)) e.preventDefault(); }
  });
}

/* D: ポインタの下の音を削除(それが選択に入っていれば、選択ごと)。ポインタの下に音がなければ、選択中の音を削除。
   押したままポインタを動かすと、通った音を消す(クリック不要)。1 回の押下は、⌘Z 1 回で戻る */
function eraser(app: App) {
  let pointer = { x: -1, y: -1 }, held: { x: number; y: number } | null = null;   // held = D を押している間の状態 { x, y, erased }
  const noteAt = (x: number, y: number) => document.elementFromPoint(x, y)?.closest('.sn, .nt, .tp') as (Element & { erase?: () => void }) | null | undefined;
  const deleteSelection = () => { const key = { key: 'Delete', preventDefault() {} }; return app.keys.lanes?.(key) || app.keys.roll?.(key); };
  document.addEventListener('keydown', e => {
    if (e.code !== 'KeyD' || e.metaKey || e.ctrlKey || e.altKey || dialog() || textInput(e.target)) return;
    e.preventDefault(); if (e.repeat || held) return;
    held = { x: pointer.x, y: pointer.y };
    const el = noteAt(pointer.x, pointer.y);
    if (el?.erase && !el.classList.contains('sel')) el.erase();
    else deleteSelection();
  });
  document.addEventListener('keyup', e => { if (e.code === 'KeyD') held = null; });
  window.addEventListener('blur', () => { held = null; });
  document.addEventListener('pointermove', e => {
    pointer = { x: e.clientX, y: e.clientY };
    if (!held) return;
    const n = Math.max(1, Math.ceil(Math.hypot(e.clientX - held.x, e.clientY - held.y) / 4)), { x, y } = held;   // 速く動かしても飛ばさないように、4px ごとに調べる
    for (let i = 1; i <= n; i++) noteAt(x + (e.clientX - x) * i / n, y + (e.clientY - y) * i / n)?.erase?.();
    held.x = e.clientX; held.y = e.clientY;
  }, true);
}

// ピンチ(Chrome などは ctrlKey つきの wheel、Safari は gesture イベント)と Ctrl+ホイール
function pinch(app: App) {
  const where = (el: any) => el?.closest('#arr') ? 'arr' : el?.closest('#rcol') ? 'roll' : null;
  document.addEventListener('wheel', ev => {
    const w = ev.ctrlKey && where(ev.target); if (!w) return;
    ev.preventDefault(); app.pinchZoom(Math.exp(-clamp(ev.deltaY, -25, 25) * .01), ev.clientX, w === 'roll');
  }, { passive: false });
  let scale = 1;
  const gesture = (ev: any) => {
    const w = where(document.elementFromPoint(ev.clientX, ev.clientY)); if (!w) return;
    ev.preventDefault();
    if (ev.type === 'gesturechange') app.pinchZoom(ev.scale / scale, ev.clientX, w === 'roll');
    scale = ev.scale;
  };
  document.addEventListener('gesturestart', gesture); document.addEventListener('gesturechange', gesture);
}

export function installShortcuts(app: App) {
  keys(app); eraser(app);
  // 選び終えた選択欄は、フォーカスを外す(残ると、T や Space が選択欄の操作になる)
  document.addEventListener('change', e => { const el = e.target as HTMLElement; if (el.tagName === 'SELECT') el.blur(); });
  document.addEventListener('keydown', e => { if (e.code === 'Space' && !dialog() && !busy(e)) { e.preventDefault(); if (!app.s.waiting) app.s.playing ? app.audio.stop() : app.audio.start(); } });
  pinch(app);
}
