// daw_codegen.py(Python)を呼ぶ。コードの生成と曲の検証は、画面のテストでも本物を使う
import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';

let child: ChildProcessWithoutNullStreams | null = null;
const waiting: ((line: string) => void)[] = [];

function start() {
  child = spawn('uv', ['run', 'python', fileURLToPath(new URL('./codegen_bridge.py', import.meta.url))], { cwd: fileURLToPath(new URL('../..', import.meta.url)) });
  createInterface({ input: child.stdout }).on('line', line => waiting.shift()?.(line));
  child.stderr.pipe(process.stderr);
}

function call<T>(fn: string, arg?: unknown): Promise<T> {
  if (!child) start();
  return new Promise((resolve, reject) => {
    waiting.push(line => { const r = JSON.parse(line); if (r.error) reject(new Error(r.error)); else resolve(r.ok); });
    child!.stdin.write(JSON.stringify({ fn, arg }) + '\n');
  });
}
export const catalog = () => call<Record<string, unknown>>('catalog');
export const validate = (project: unknown) => call<any>('validate', project);
export const generate = (project: unknown) => call<string>('generate', project);
