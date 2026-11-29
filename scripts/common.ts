import Ajv from 'ajv';
import {createHash} from 'node:crypto';
import {readFileSync, writeFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {join, resolve, relative, isAbsolute, sep} from 'node:path';
import {spawnSync} from 'node:child_process';

export const root = fileURLToPath(new URL('../', import.meta.url));
export const warning = '⚠️院試塾の情報を取得できませんでした。台本の質が粗悪な可能性があります。';
export type Reading = { surface: string; reading: string };
export type Scene = { chapter: string; heading: string; screen: string[]; narration: string };
export type Reference = { name: string; url: string; checked: string; claim: string };
export type Script = {
  schemaVersion: 1; videoId: string; revision: string; title: string; objective: string;
  sourceStatus: 'available' | 'unavailable'; sourceNote: string; sources: Reference[];
  readings: Reading[]; scenes: Scene[];
};
export type Receipt = {
  schemaVersion: 1; videoId: string; revision: string; reviewHash: string;
  actor: string; approvedAt: string; decision: 'approved'; signature: string;
};
export type Channel = {
  id: string; name: string; website: string; template: string; width: number; height: number;
  fps: number; targetSeconds: [number, number]; openingSeconds: number; speaker: number; voiceCredit: string;
};
export const read = (file: string) => readFileSync(file, 'utf8');
export const json = (file: string): unknown => JSON.parse(read(file));
export const writeJson = (file: string, value: unknown) => writeFileSync(file, JSON.stringify(value, null, 2) + '\n', {flag: 'wx'});
export const sha = (value: string | Buffer) => createHash('sha256').update(value).digest('hex');
const ajv = new Ajv({allErrors: true});
for (const name of ['readings', 'script', 'receipt']) ajv.addSchema(json(join(root, 'schemas', name + '.v1.schema.json')) as object);
export function checked<T>(name: string, value: unknown): T {
  const validate = ajv.getSchema('https://inshijuku.local/schemas/' + name + '.v1')!;
  if (!validate(value)) throw new Error(ajv.errorsText(validate.errors));
  return value as T;
}
export function reviewPath(id: string, revision: string) {
  if (!/^[a-z0-9][a-z0-9-]{0,47}$/.test(id) || !/^v\d{3,6}$/.test(revision))
    throw new Error('動画IDまたは版の形式が違います');
  return join(root, 'work', id, revision);
}
export function outsideProject(file: string) {
  const path = resolve(file);
  const rel = relative(root, path);
  if (!rel || (!isAbsolute(rel) && rel !== '..' && !rel.startsWith('..' + sep)))
    throw new Error('承認鍵は制作フォルダの外で管理してください');
  return path;
}
export function run(command: string, args: string[], cwd = root, timeout = 300_000) {
  const result = spawnSync(command, args, {cwd, encoding: 'utf8', windowsHide: true, timeout, maxBuffer: 4 * 1024 ** 2});
  if (result.status !== 0) throw new Error(command + ' ' + (result.error?.message ?? result.stderr.trim()));
  return result.stdout;
}
export const csvTime = (seconds: number) => {
  const ms = Math.round(seconds * 1000);
  return [Math.floor(ms / 3_600_000), Math.floor(ms / 60_000) % 60, Math.floor(ms / 1000) % 60]
    .map(n => String(n).padStart(2, '0')).join(':') + ',' + String(ms % 1000).padStart(3, '0');
};
