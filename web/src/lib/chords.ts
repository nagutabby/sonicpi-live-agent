import type { App } from './app.svelte';
import { PCN } from './music';
import type { Chord } from './types';

export const chordNotes = (app: App, c: Chord | null | undefined) => !c ? '' : app.s.cat.chords[c[1]]!.map(i => PCN[app.roots()[(app.roots().indexOf(c[0]) + i) % 12]!]).join(' ');
