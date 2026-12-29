<script lang="ts">
  // 音色の選択画面を開くボタン
  import type { App } from '../../lib/app.svelte';
  import { closeSoundPop, openPicker } from '../../lib/popups';
  import type { Kind } from '../../lib/types';
  import SoundList from './SoundList.svelte';
  let { app, kind, value, onpick, preview }: { app: App; kind: Kind; value: string; onpick: (n: string) => void; preview: (n: string) => void } = $props();

  function open(ev: MouseEvent) {
    closeSoundPop();
    const btn = ev.currentTarget as HTMLElement;
    openPicker(SoundList, { app, kind, value, onpick, preview, rect: btn.getBoundingClientRect() }, btn);
  }
</script>

<button style="width:150px;text-align:left;overflow:hidden;text-overflow:ellipsis;white-space:nowrap" title="音色を選ぶ" onclick={open}>{value} ▾</button>
