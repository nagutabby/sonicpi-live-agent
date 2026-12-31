// 再生(▶ は Sonic Pi の本物の音)と、試し聴き(ブラウザの簡易シンセ)
import type { App } from './app.svelte';
import { qs, clamp } from './dom';
import { CELLS_PER_BEAT, NAMES, ampOf, midi } from './music';
import { isNoise, noiseRms } from './noise';
import type { PreviewEvent } from './mine';
import type { Chord, NoiseBand, NoiseFilter, Track, Voice } from './types';
import { beatSeconds, secondsBeat } from './tempo';

export interface Audio {
  start(): Promise<void>;
  stop(): void;
  seek(cell: number): void;
  hit(t: Track, cell: number): void;
  chordBlip(c: Chord): void;
  loopChanged(): void;
  blip(m: number, t: Track): void;
  audition(t: Pick<Track, 'kind' | 'voice'>): Promise<void>;
  /** 短い範囲を繰り返し鳴らす(ブラウザの簡易音)。source は周ごとに呼ぶので、鳴らす内容を途中で変えられる */
  preview(source: () => { events: PreviewEvent[]; beats: number }, onLap: (lap: number) => void, onStop: () => void): void;
  previewStop(): void;
}

export function createAudio(app: App): Audio {
  const S = app.s;
  let ac: AudioContext = null!, master: GainNode = null!;
  let dest: AudioNode | null = null;   // 鳴らす先(繰り返し試聴は、止めたら予約した音も消せるように別の口を使う)
  const init = () => { if (ac) return; ac = new AudioContext(); const comp = ac.createDynamicsCompressor(); master = ac.createGain(); master.gain.value = .6; master.connect(comp); comp.connect(ac.destination); };
  function pan(node: AudioNode, p: number) { if (!ac.createStereoPanner) return node; const s = ac.createStereoPanner(); s.pan.value = p; node.connect(s); return s; }
  const sampleBuf: Record<string, AudioBuffer | null> = {}, sampleLoading: Record<string, Promise<AudioBuffer | null>> = {};
  const loadSample = (name: string): Promise<AudioBuffer | null> => {   // Sonic Pi の本物のサンプルを読み込む(失敗したら簡易音にする)
    if (name in sampleBuf) return Promise.resolve(sampleBuf[name]!);
    init();
    return sampleLoading[name] ||= fetch('/api/sample/' + name).then(r => r.ok ? r.arrayBuffer() : Promise.reject()).then(b => ac.decodeAudioData(b)).then(b => sampleBuf[name] = b).catch(() => sampleBuf[name] = null);
  };
  const midiHz = (m: number) => 440 * 2 ** ((m - 69) / 12);
  let noise: AudioBuffer | null = null;
  const noiseBuf = () => { if (noise) return noise; const b = ac.createBuffer(1, ac.sampleRate, ac.sampleRate), d = b.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; return noise = b; };
  const ENV: Record<string, [number, number]> = { pluck: [.004, .08], stab: [.01, .12], pad: [.25, .5], swell: [.3, .05] };
  function drum(name: string, when: number, amp: number, p: number, maxSec?: number) {
    if (sampleBuf[name]) { const src = ac.createBufferSource(); src.buffer = sampleBuf[name]!; const g = ac.createGain(); g.gain.value = amp * .9; src.connect(g); pan(g, p).connect(dest || master); src.start(when); if (maxSec) { g.gain.setValueAtTime(amp * .9, when + maxSec - .15); g.gain.linearRampToValueAtTime(0, when + maxSec); src.stop(when + maxSec); } return; }
    if (!(name in sampleBuf)) loadSample(name);
    const out = ac.createGain(); const pn = pan(out, p); pn.connect(dest || master); out.gain.value = amp * .9;
    if (/^bd|kick|boom/.test(name)) { const o = ac.createOscillator(); o.frequency.setValueAtTime(140, when); o.frequency.exponentialRampToValueAtTime(42, when + .18); const e = ac.createGain(); e.gain.setValueAtTime(1, when); e.gain.exponentialRampToValueAtTime(.001, when + .35); o.connect(e).connect(out); o.start(when); o.stop(when + .4); }
    else if (/sn|snare|snap|clap/.test(name)) { const n = ac.createBufferSource(); n.buffer = noiseBuf(); const f = ac.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 1800; const e = ac.createGain(); e.gain.setValueAtTime(.8, when); e.gain.exponentialRampToValueAtTime(.001, when + .18); n.connect(f).connect(e).connect(out); n.start(when, Math.random()); n.stop(when + .2); const o = ac.createOscillator(); o.frequency.value = 190; const e2 = ac.createGain(); e2.gain.setValueAtTime(.5, when); e2.gain.exponentialRampToValueAtTime(.001, when + .1); o.connect(e2).connect(out); o.start(when); o.stop(when + .12); }
    else { const n = ac.createBufferSource(); n.buffer = noiseBuf(); const f = ac.createBiquadFilter(); f.type = 'highpass'; f.frequency.value = /hat|cymbal|tick|ride/.test(name) ? 7000 : 2500; const e = ac.createGain(); const d = /open|cymbal_open|ride/.test(name) ? .3 : .05; e.gain.setValueAtTime(.5, when); e.gain.exponentialRampToValueAtTime(.001, when + d); n.connect(f).connect(e).connect(out); n.start(when, Math.random()); n.stop(when + d + .02); }
  }
  /* noise_eq: ▶ と同じ式のフィルタにノイズを通す。m = null はドラム。大きさは、▶ の wav と同じく EQ の形によらず揃える */
  function noiseSound(v: Voice, m: number | null, when: number, dur: number, amp: number) {
    const drums = m === null, base = drums ? null : midiHz(m);
    const rms = noiseRms(v, base); if (rms < 1e-6) return;
    const src = ac.createBufferSource(); src.buffer = noiseBuf(); src.loop = true;
    const filter = (type: string, hz: number, q: number, gain: number) => {
      const f = ac.createBiquadFilter(); f.type = (type === 'peak' ? 'peaking' : type) as BiquadFilterType;
      f.frequency.value = Math.min(hz, ac.sampleRate * .49); f.Q.value = /pass$/.test(type) && type !== 'bandpass' ? 20 * Math.log10(q) : q; f.gain.value = gain;
      return f;
    };
    let node: AudioNode = src;
    const bands = (v.bands ?? []) as NoiseBand[];
    if (bands.length) {
      const sum = ac.createGain();
      for (const b of bands) { const hz = b.freq * (base ?? 1); if (hz >= ac.sampleRate * .49) continue; const g = ac.createGain(); g.gain.value = 10 ** (b.gain / 20); src.connect(filter('bandpass', hz, b.q, 0)).connect(g).connect(sum); }
      node = sum;
    }
    for (const x of (v.eq ?? []) as NoiseFilter[]) node = node.connect(filter(x.type, x.freq, x.q, x.gain));
    if (!drums) node = node.connect(filter('lowpass', clamp(midiHz(v.cutoff ?? 130), 120, 20000), 1, 0));
    const level = amp * (drums ? .25 : .2) / (rms * .577);   // .577 = 一様なノイズの平均の大きさ
    const g = ac.createGain(); let end: number;
    if (drums) {
      const decay = v.decay as number ?? .2; end = when + decay;
      g.gain.setValueAtTime(level, when); g.gain.exponentialRampToValueAtTime(Math.max(level * .001, 1e-6), end);
    } else {
      const [att, rel] = ENV[v.env!] || [.01, .1], hold = when + Math.max(dur, att); end = hold + rel;
      g.gain.setValueAtTime(0, when); g.gain.linearRampToValueAtTime(level, when + att); g.gain.setValueAtTime(level, hold); g.gain.linearRampToValueAtTime(0, end);
    }
    pan(node.connect(g), v.pan ?? 0).connect(dest || master);
    src.start(when, Math.random()); src.stop(end + .02);
  }
  /** ドラム 1 打。noise_eq はノイズから、ほかは Sonic Pi のサンプルで鳴らす */
  const beat = (v: Voice, when: number, amp: number, maxSec?: number) => isNoise(v) ? noiseSound(v, null, when, 0, amp) : drum(v.name, when, amp, v.pan!, maxSec);
  function tone(t: Pick<Track, 'voice'>, m: number, when: number, dur: number, amp: number) {
    const v = t.voice, nm = v.name, [att, rel] = ENV[v.env!] || [.01, .1];
    if (isNoise(v)) return noiseSound(v, m, when, dur, amp);
    const type: OscillatorType = /saw|dsaw|prophet|blade|hoover|growl/.test(nm) ? 'sawtooth' : /square|pulse|tb303|chip/.test(nm) ? 'square' : /tri|piano|pluck|kalimba|bell/.test(nm) ? 'triangle' : 'sine';
    const f = ac.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = clamp(midiHz(v.cutoff!), 120, 18000);
    const g = ac.createGain(); g.gain.setValueAtTime(0, when); g.gain.linearRampToValueAtTime(amp, when + att); g.gain.setValueAtTime(amp, when + Math.max(dur, att)); g.gain.linearRampToValueAtTime(0, when + Math.max(dur, att) + rel);
    f.connect(g); pan(g, v.pan!).connect(dest || master);
    for (const d of /super|dsaw|prophet/.test(nm) ? [-9, 9] : [0]) { const o = ac.createOscillator(); o.type = type; o.frequency.value = midiHz(m); o.detune.value = d; o.connect(f); o.start(when); o.stop(when + Math.max(dur, att) + rel + .02); }
  }
  function hit(t: Track, cell: number) {
    init(); const when = ac.currentTime, v = t.voice;
    if (t.kind === 'fx') return;   // エフェクトはブラウザの試聴では鳴らさない
    if (t.kind !== 'drum') { for (const n of t.notes!) if (Math.round(n[0] * CELLS_PER_BEAT) === cell) tone(t, midi(n[1]), when, n[2] * 60 / S.P.bpm, ampOf(t, n[3]) * .25); return; }
    for (const x of t.hits!) if (Math.round(x[0] * CELLS_PER_BEAT) === cell) beat(v, when, ampOf(t, x[1]));
  }
  const chordBlip = (c: Chord) => { init(); ac.resume(); const t = { voice: { name: 'saw', pan: 0, cutoff: 90, env: 'stab' } }; const base = NAMES.indexOf(c[0]) + 60, iv = S.cat.chords[c[1]]!; iv.forEach(x => tone(t, base + x, ac.currentTime + .01, .5, .15 / Math.sqrt(iv.length))); };

  const region = (): [number, number] => { const cb = app.cellsBar(); return S.loopR ? [S.loopR.a * cb, (S.loopR.b + 1) * cb] : [0, app.totalCells()]; };
  const rec = new URLSearchParams(location.search).has('rec');
  /* ▶ は Sonic Pi の本物の音(サーバーの常駐 Sonic Pi に、再生位置から先のコードを送る)。縦線は経過時間から出すので、数十 ms ずれることがある */
  let t0 = 0, seg: { from: number; first: number; back: number; lap: number } = null!, token = 0, endAt = Infinity;   // endAt = 繰り返さないとき、止める時刻(秒。再生開始から)
  const LEAD = .5;   // Sonic Pi が音を先行して予約する時間(秒)。縦線をこの分だけ遅らせる
  let pv: { timer: ReturnType<typeof setInterval>; out: GainNode; onStop: () => void } | null = null;
  function previewStop() {
    if (!pv) return;
    clearInterval(pv.timer); pv.out.disconnect(); const done = pv.onStop; pv = null; done();
  }
  function preview(source: () => { events: PreviewEvent[]; beats: number }, onLap: (lap: number) => void, onStop: () => void) {
    previewStop(); init(); ac.resume();
    const out = ac.createGain(); out.connect(master);
    let cur = source(), i = 0, lap = 0, head = ac.currentTime + .08;
    for (const e of cur.events) { const t = S.P.tracks.find(x => x.id === e.tid); if (t?.kind === 'drum' && !isNoise(t.voice)) loadSample(t.voice.name); }
    const tick = () => {
      const sec = 60 / S.P.bpm, horizon = ac.currentTime + .15;
      for (;;) {
        if (i >= cur.events.length) {
          if (head + cur.beats * sec > horizon) return;
          head += cur.beats * sec; i = 0; cur = source(); onLap(++lap); continue;
        }
        const e = cur.events[i]!, when = head + e.beat * sec;
        if (when > horizon) return;
        i++;
        const t = S.P.tracks.find(x => x.id === e.tid); if (!t) continue;
        dest = out;
        if (e.midi === undefined) beat(t.voice, when, ampOf(t, e.vel));
        else tone(t, e.midi, when, e.len * sec, ampOf(t, e.vel) * .25);
        dest = null;
      }
    };
    pv = { timer: setInterval(tick, 25), out, onStop };
    tick();
  }
  async function start() {
    previewStop();
    const my = ++token, [rs, re] = region(), from = S.cursor >= rs && S.cursor < re ? S.cursor : rs;
    app.say('Sonic Pi を準備中…(最初の1回は数秒〜十数秒かかります)'); S.waiting = true;
    try {
      const sent = S.loop, r = await app.api('/api/play', { project: S.P, start_cell: from, end_cell: re, loop: sent, loop_from: rs });
      if (my !== token) { app.api('/api/stop', {}).catch(() => {}); return; }
      if (r.check) app.say(r.check, 1); else app.say('Sonic Pi で再生中');
      seg = { from, first: re - from, back: rs, lap: re - rs }; t0 = performance.now() + LEAD * 1000; S.playing = true; endAt = S.loop ? Infinity : firstSec(); if (sent !== S.loop) loopChanged(); if (rec) document.title = 'REC_PLAYING'; requestAnimationFrame(frame);
    } catch (e: any) { app.say(e.message, 1); } finally { S.waiting = false; }
  }
  function stop() {
    previewStop();
    token++; if (S.playing) app.api('/api/stop', {}).catch(() => {}); if (rec && S.playing) document.title = 'REC_END';
    S.playing = false; app.say(''); app.setPlayhead(S.cursor);
  }
  const elapsed = () => Math.max(0, (performance.now() - t0) / 1000);   // 再生開始からの秒数
  const secAt = (cell: number) => beatSeconds(S.P, cell / CELLS_PER_BEAT);   // テンポの点を含めた、曲の頭からの秒数
  const firstSec = () => secAt(seg.from + seg.first) - secAt(seg.from), lapSec = () => secAt(seg.back + seg.lap) - secAt(seg.back);
  function position(sec: number) {   // 再生開始から sec 秒後の、曲の中の位置(マス)
    const one = sec < firstSec(), head = one ? seg.from : seg.back, since = one ? sec : (sec - firstSec()) % lapSec();
    return secondsBeat(S.P, secAt(head) + since) * CELLS_PER_BEAT;
  }
  function loopChanged() {   // 再生中の入り切り: 切ったら今の周の終わりで止める。音は途切れさせない
    if (!S.playing) return;
    const c = elapsed();
    endAt = S.loop ? Infinity : c < firstSec() ? firstSec() : firstSec() + (Math.floor((c - firstSec()) / lapSec()) + 1) * lapSec();
    app.api('/api/loop', { loop: S.loop }).catch((e: Error) => app.say(e.message, 1));
  }
  function seek(cell: number) { if (!S.playing) return; stop(); S.cursor = cell; start(); }
  function frame() {
    if (!S.playing) return;
    if (performance.now() >= t0) qs('#recflag')?.remove();
    const sec = elapsed();
    if (sec >= endAt) { stop(); return; }
    const pos = position(sec); app.setPlayhead(pos); app.follow(pos); requestAnimationFrame(frame);
  }
  return {
    start, stop, seek, hit, chordBlip, loopChanged, preview, previewStop,
    blip: (m: number, t: Track) => { init(); ac.resume(); tone(t, m, ac.currentTime, .25, ampOf(t, S.lastVel) * .25); },
    audition: async (t: Pick<Track, 'kind' | 'voice'>) => {
      if (t.kind === 'fx') { app.say('エフェクトは単独では鳴りません。▶ で曲を鳴らして確かめます'); return; }
      init(); ac.resume(); if (t.kind === 'drum' && !isNoise(t.voice)) await loadSample(t.voice.name); const w = ac.currentTime + .02;
      if (t.kind === 'drum') beat(t.voice, w, ampOf(t, S.lastVel), 2); else tone(t, t.kind === 'bass' ? 36 : 64, w, .6, ampOf(t, S.lastVel) * .3);
    },
  };
}
