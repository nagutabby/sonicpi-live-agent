<script lang="ts">
  // 状態どうしのつじつまと、px で決まる表示(マスの幅・再生位置の線)を追従させる
  import { untrack } from 'svelte';
  import type { App } from '../../lib/app.svelte';
  let { app }: { app: App } = $props();
  const s = untrack(() => app.s);

  $effect.pre(() => {   // 小節が減ったら、はみ出す選択・ループ範囲を直す
    const bars = s.P?.bars; if (!bars) return;
    untrack(() => {
      for (const b of [...s.bsel.bars]) if (b >= bars) s.bsel.bars.delete(b);
      if (s.loopR && s.loopR.a >= bars) { s.loopR = null; s.loopPend = null; } else if (s.loopR && s.loopR.b > bars - 1) s.loopR.b = bars - 1;
    });
  });
  $effect.pre(() => {   // 音の選択は、選んでいるトラックの中だけ(見ていない音が Delete で消えないように)
    const id = s.selId;
    untrack(() => {
      if (s.dsel.tid && s.dsel.tid !== id) app.clearLaneSel();
      if (s.nsel.size && !app.sel()?.notes?.some(n => s.nsel.has(n))) s.nsel.clear();
    });
  });
  $effect(() => {
    if (!s.P) return;
    void [s.P.bars, s.P.meter, s.P.tracks.length];
    untrack(() => app.fit());
  });
  $effect(() => {
    if (!s.P) return;
    void [s.P.bars, s.P.meter, s.P.tracks.length, s.cursor];
    untrack(() => { if (!s.playing) app.setPlayhead(s.cursor); });
  });
</script>

<svelte:window onresize={() => { if (s.P) { app.fit(); app.setPlayhead(s.cursor); } }} />
