import {existsSync} from 'node:fs';
import {join} from 'node:path';
import {json, root, run} from './common.ts';

type Tools = {chrome: {windows: string[]; override: string}; voicevox: {port: number; override: string}};
const settings = json(join(root, 'config', 'toolchain.json')) as Tools;
export function chrome() {
  const path = process.env[settings.chrome.override] || settings.chrome.windows.find(existsSync);
  if (!path || !existsSync(path)) throw new Error('Chrome をインストールするか KIT_CHROME に実行ファイルを指定してください');
  return path;
}
export async function voice(path: string, options?: RequestInit) {
  const port = Number(process.env[settings.voicevox.override] ?? settings.voicevox.port);
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('VOICEVOXのポートが不正です');
  let result: Response;
  try {
    result = await fetch('http://127.0.0.1:' + port + path, {
      ...options, redirect: 'error', signal: AbortSignal.timeout(60_000),
    });
  } catch (error) {
    throw new Error('ローカルのVOICEVOXに接続できません。起動とポートを確認してください', {cause: error});
  }
  if (!result.ok) throw new Error('VOICEVOX ' + path.split('?')[0] + ' が失敗しました (HTTP ' + result.status + ')');
  return result;
}
export function checkLocal() {
  const [major, minor] = process.versions.node.split('.').map(Number);
  if (major !== 24 || minor < 12) throw new Error('Node.js 24.12以降の24系が必要です');
  const video = run('ffmpeg', ['-hide_banner', '-encoders']);
  const filters = run('ffmpeg', ['-hide_banner', '-filters']);
  if (!/\blibx264\b/.test(video) || !/\baac\b/.test(video) || !/\bass\b/.test(filters))
    throw new Error('libx264、AAC、libass を含む FFmpeg が必要です');
  return {node: process.version, ffmpeg: run('ffmpeg', ['-version']).split(/\r?\n/)[0],
    ffprobe: run('ffprobe', ['-version']).split(/\r?\n/)[0], chrome: chrome()};
}
