/**
 * 画面(web/src)のコンポーネントテストの土台。書き方は docs/test-spec.md。
 *
 * サーバーは起動しない。Playwright がブラウザの通信を横取りし、このファイルの FakeServer が答える。
 * そのため work/ には一切触れず、Sonic Pi も動かない(音は鳴らない)。
 */
import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { extname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium, type Browser, type Dialog, type Page, type Route } from 'playwright';
import { test as base, expect } from 'vitest';
import * as codegen from './codegen';

export { expect };
declare global {
  interface Window { daw: any; dawReady?: boolean }
}

const DIST = fileURLToPath(new URL('../dist-test', import.meta.url));
const ORIGIN = 'http://daw.test';
const TYPES: Record<string, string> = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8' };

export const STEMS = [
  { id: 'kick', name: 'キック', kind: 'drum', voice: { name: 'bd_haus', amp: 1, pan: 0 }, description: '低い打音', source: 'ai' },
  { id: 'lead', name: 'リード', kind: 'melody', voice: { name: 'prophet', amp: 0.5, pan: 0, cutoff: 100, env: 'stab' }, description: '主旋律', source: 'ai' },
  { id: 'mine', name: '手作りベル', kind: 'melody', voice: { name: 'pretty_bell', amp: 0.5, pan: 0, cutoff: 100, env: 'stab' }, description: '自作', source: 'user' }
];

export function drum({ tid = 'kick', hits = [0, 1, 2, 3], name = 'キック', ...extra }: Record<string, any> = {}): any {
  return { id: tid, name, kind: 'drum', voice: { name: 'bd_haus', amp: 1, pan: 0 }, hits: (hits as number[]).map(b => [b, 100]), ...extra };
}
export function melody({ tid = 'mel', notes = [[0, 'c5', 1], [1, 'eb5', 1], [2, 'g5', 1]], name = 'メロディ', ...extra }: Record<string, any> = {}): any {
  return { id: tid, name, kind: 'melody', voice: { name: 'prophet', amp: 1, pan: 0, cutoff: 100, env: 'stab' }, notes: (notes as any[][]).map(n => n.length === 3 ? [...n, 80] : [...n]), ...extra };
}
export function reverb({ tid = 'verb', targets = ['mel'] }: { tid?: string; targets?: string[] } = {}): any {
  return { id: tid, name: 'リバーブ', kind: 'fx', voice: { name: 'reverb', mix: 0.4, params: { room: 0.6 } }, targets: [...targets] };
}
export function sidechain({ tid = 'sc', steps = 'X...X...', targets = ['mel'] }: { tid?: string; steps?: string; targets?: string[] } = {}): any {
  return { id: tid, name: 'サイドチェイン', kind: 'fx', voice: { name: 'sidechain', params: { depth: 0.8, release: 0.4 } }, targets: [...targets], steps: steps.padEnd(64, '.') };
}
export function project(tracks: any[] = [], { name = 'song', bars = 4, ...extra }: Record<string, any> = {}): any {
  return {
    name, bpm: 120, bars, meter: 4, key: { root: 'c', scale: 'minor' },
    prog: [['c', 'minor'], ['ab', 'major'], ['eb', 'major'], ['bb', 'major']].slice(0, bars),
    tracks: tracks.length ? tracks : [drum(), melody()], ...extra
  };
}

/** Python の真偽値と同じ判定(空の配列・空のオブジェクトは偽) */
export const truthy = (v: unknown) => Array.isArray(v) ? v.length > 0 : v !== null && typeof v === 'object' && Object.getPrototypeOf(v) === Object.prototype ? Object.keys(v).length > 0 : Boolean(v);
export const sorted = <T>(v: Iterable<T>) => [...v].sort((a: any, b: any) => a < b ? -1 : a > b ? 1 : 0);
export const range = (a: number, b?: number) => b === undefined ? Array.from({ length: a }, (_, i) => i) : Array.from({ length: b - a }, (_, i) => a + i);

type XY = number[];

/** daw_server.py の代わり。受け取った POST を posts に残す。 */
export class FakeServer {
  projects: Record<string, any> = {};
  stems: any[];
  presets: any[];
  posts: [string, any][] = [];

  constructor(projects: any[], stems: any[], presets: any[]) {
    for (const p of projects) this.projects[p.name] = structuredClone(p);
    this.stems = structuredClone(stems);
    this.presets = structuredClone(presets);
  }

  async handle(route: Route) {
    const u = new URL(route.request().url()), path = u.pathname;
    if (route.request().method() === 'POST') return this.post(route, path, route.request().postDataJSON() ?? {});
    const file = path === '/' ? '/index.html' : path;
    if (!file.startsWith('/api/')) {
      if (!existsSync(DIST + file)) return route.fulfill({ status: 404, body: '' });
      return route.fulfill({ body: await readFile(DIST + file), contentType: TYPES[extname(file)] ?? 'application/octet-stream' });
    }
    const data: Record<string, () => unknown> = {
      '/api/catalog': codegen.catalog, '/api/version': () => ({ version: 'v1' }),
      '/api/stems': () => ({ stems: this.stems }), '/api/presets': () => ({ presets: this.presets }),
      '/api/projects': () => ({ projects: Object.keys(this.projects) }),
      '/api/project': () => codegen.validate(this.projects[u.searchParams.get('name')!])
    };
    if (!data[path]) return route.fulfill({ status: 404, body: '{}', contentType: 'application/json' });
    return route.fulfill({ body: JSON.stringify(await data[path]()), contentType: 'application/json' });
  }

  private async post(route: Route, path: string, body: any) {
    this.posts.push([path, body]);
    let out: any = { ok: true };
    if (path === '/api/project/rename') {
      const { from: old, to: name } = body;
      if (Object.keys(this.projects).some(n => n.toLowerCase() === name.toLowerCase() && n !== old)) {
        return route.fulfill({ status: 409, body: JSON.stringify({ error: `「${name}」は既にあります` }), contentType: 'application/json' });
      }
      this.projects[name] = { ...this.projects[old], name };
      delete this.projects[old];
    } else if (path === '/api/project') this.projects[body.project.name] = body.project;
    else if (path === '/api/code') out = { code: await codegen.generate(body.project), check: { code: 0, output: '' } };
    else if (path === '/api/export') out = { ok: true, path: 'work/x.rb', check: { code: 0, output: '' } };
    else if (path === '/api/stem') {
      out = { ok: true, id: body.id || 'new_stem' };
      this.stems = [...this.stems.filter(s => s.id !== out.id), { id: out.id, source: 'user', description: '', ...body.stem }];
    } else if (path === '/api/stem/delete') this.stems = this.stems.filter(s => s.id !== body.id);
    else if (path === '/api/preset') this.presets.push({ id: 'p1', ...body.preset });
    else if (path === '/api/preset/delete') this.presets = this.presets.filter(s => s.id !== body.id);
    return route.fulfill({ body: JSON.stringify(out), contentType: 'application/json' });
  }
}

export interface OpenOptions { projects?: any[]; stems?: any[]; presets?: any[]; only?: string; track?: string; query?: string }

/** テスト本文を「操作の言葉」で書くための補助。画面の内部の作りは、ここだけが知る。 */
export class Daw {
  server!: FakeServer;
  dialogs: string[] = [];
  answers: (string | boolean)[] = [];   // 次の prompt / confirm への返事(false = キャンセル)
  errors: string[] = [];

  constructor(public page: Page) {
    page.on('dialog', d => this.dialog(d));
    page.on('pageerror', e => this.errors.push(String(e)));
  }

  private async dialog(d: Dialog) {
    this.dialogs.push(d.message());
    const a = this.answers.shift() ?? null;
    if (a === false || (a === null && d.type() === 'prompt')) await d.dismiss();
    else if (typeof a === 'string') await d.accept(a);
    else await d.accept();
  }

  // ---- 開く
  /** 曲を開く。only = 単体で確かめるコンポーネント名(なしは画面全体)。track = 選ぶトラック。 */
  async open(proj?: any, { projects = [], stems = STEMS, presets = [], only, track, query = '' }: OpenOptions = {}) {
    proj ||= project();
    this.server = new FakeServer([proj, ...projects], stems, [...presets]);
    await this.page.route(`${ORIGIN}/**`, r => this.server.handle(r));
    const url = only ? `${ORIGIN}/harness.html?component=${only}` + (track ? `&track=${track}` : '') : `${ORIGIN}/${query}`;
    await this.page.goto(url);
    await this.page.waitForFunction(() => window.dawReady);
    if (track && !only) await this.selectTrack(track);
    await this.page.waitForTimeout(60);
  }

  async selectTrack(tid: string) {
    await this.page.locator(`.hd[data-tid="${tid}"] .nm`).click();
    await this.page.waitForTimeout(60);
  }

  // ---- 状態を読む
  /** 画面の状態を読む。name は lib/app.svelte.ts の s の項目。 */
  st(name: string, expr = 'x'): Promise<any> {
    return this.page.evaluate(`(() => { const x = window.daw.s.${name}; return ${expr}; })()`);
  }
  track(tid: string): Promise<any> { return this.st('P', `x.tracks.find(t => t.id === '${tid}')`); }
  tids(): Promise<string[]> { return this.st('P', 'x.tracks.map(t => t.id)'); }
  async hits(tid = 'kick'): Promise<number[]> { return (await this.track(tid)).hits.map((h: number[]) => h[0]); }
  async notes(tid = 'mel'): Promise<any[][]> { return (await this.track(tid)).notes.map((n: any[]) => n.slice(0, 3)); }
  async selectedHits(): Promise<number[]> { return sorted((await this.st('dsel', '[...x.cells]') as number[]).map(c => c / 4)); }
  selectedNotes(): Promise<number> { return this.st('nsel', 'x.size'); }
  posts(path: string): any[] { return this.server.posts.filter(([p]) => p === path).map(([, b]) => b); }
  /** 自動保存(0.7 秒後)を待って、サーバーに届いた曲を返す。 */
  async saved(name = 'song'): Promise<any> {
    await this.page.waitForTimeout(900);
    return this.server.projects[name];
  }

  // ---- 操作
  async useTool(name: 'select' | 'pencil') {
    await this.page.keyboard.press('Escape');
    const button = this.page.locator(name === 'select' ? '#tsel' : '#tpen');
    if (await button.count()) await button.click();
    else await this.page.evaluate(n => window.daw.setTool(n), name);   // 道具のボタンがない部品の単体テスト
  }

  async press(key: string) {
    await this.page.keyboard.press(key);
    await this.page.waitForTimeout(30);
  }

  /** 元に戻す単位が分かれるまで待つ(0.5 秒以内の操作は 1 つにまとまる)。 */
  async settle() { await this.page.waitForTimeout(600); }

  async box(selector: string, nth = 0) {
    const el = this.page.locator(selector).nth(nth);
    await el.scrollIntoViewIfNeeded();
    return (await el.boundingBox())!;
  }

  /** ドラムのレーンの cell 番目(16分)のマスの中央。 */
  async cell(tid: string, cell: number, { dy = 0.5 } = {}): Promise<[number, number]> {
    const b = await this.box(`.lane[data-tid="${tid}"]`);
    return [b.x + (cell + 0.5) * await this.cw(), b.y + b.height * dy];
  }

  cw(): Promise<number> {
    return this.page.evaluate(() => parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--cw')));
  }

  rcw(): Promise<number> { return this.st('RCW'); }

  /** ピアノロールの i 番目の音の中の点。 */
  async note(i: number, dx = 0.3): Promise<[number, number]> {
    const b = await this.box('#roll .nt', i);
    return [b.x + b.width * dx, b.y + b.height / 2];
  }

  /** 文字列は押したままにする修飾キー、オブジェクトはマウスの指定。 */
  async click(xy: XY, ...rest: (string | { button?: 'left' | 'right' | 'middle'; clickCount?: number })[]) {
    const mods = rest.filter(x => typeof x === 'string'), opts = rest.find(x => typeof x !== 'string');
    for (const m of mods) await this.page.keyboard.down(m);
    await this.page.mouse.click(xy[0]!, xy[1]!, opts as object);
    for (const m of mods) await this.page.keyboard.up(m);
    await this.page.waitForTimeout(30);
  }

  async drag(a: XY, b: XY, ...mods: string[]) {
    for (const m of mods) await this.page.keyboard.down(m);
    await this.page.mouse.move(a[0]!, a[1]!);
    await this.page.mouse.down();
    await this.page.mouse.move(b[0]!, b[1]!, { steps: 6 });
    await this.page.mouse.up();
    for (const m of mods) await this.page.keyboard.up(m);
    await this.page.waitForTimeout(30);
  }

  async hover(xy: XY) { await this.page.mouse.move(xy[0]!, xy[1]!); }

  async scroll(xy: XY, dx: number, dy: number, ...mods: string[]) {
    await this.page.mouse.move(xy[0]!, xy[1]!);
    for (const m of mods) await this.page.keyboard.down(m);
    await this.page.mouse.wheel(dx, dy);
    for (const m of mods) await this.page.keyboard.up(m);
    await this.page.waitForTimeout(120);
  }
}

let shared: Promise<Browser> | null = null;

export const test = base.extend<{ browser: Browser; daw: Daw }>({
  browser: [async ({}, use) => {
    shared ??= chromium.launch({ channel: 'chrome', args: ['--mute-audio'] });
    let browser: Browser;
    try { browser = await shared; } catch (e) { throw new Error(`Google Chrome を起動できない: ${String(e).split('\n')[0]}`); }
    await use(browser);
  }, { scope: 'worker' }],
  daw: async ({ browser }, use) => {
    const context = await browser.newContext({ viewport: { width: 1600, height: 1000 } });
    const d = new Daw(await context.newPage());
    d.page.setDefaultTimeout(5000);
    await use(d);
    await context.close();
    expect(d.errors, '画面でエラーが出た').toEqual([]);
  }
});
