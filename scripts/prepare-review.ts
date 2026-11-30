import {mkdirSync, readFileSync, renameSync, writeFileSync} from 'node:fs';
import {randomUUID} from 'node:crypto';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {resolve} from 'node:path';
import {checked, json, reviewPath, root, sha, warning, writeJson} from './common.ts';
import type {Reading, Script} from './common.ts';

export function prepareReview(value: unknown) {
  const script = checked<Script>('script', value);
  if (script.sourceStatus === 'available' && !script.sources.some(s => {
    const url = new URL(s.url);
    return url.hostname === 'nishi28.com' && !url.username && !url.password;
  })) throw new Error('取得済みとする場合は、院試塾公式の出典を追加してください');
  const known = checked<Reading[]>('readings', json(join(root, 'config', 'readings.json')));
  const spoken = script.scenes.map(s => s.narration);
  const relevant = new Map<string, string>();
  for (const word of [...known, ...script.readings]) {
    if (!spoken.some(line => line.includes(word.surface))) {
      if (script.readings.includes(word)) throw new Error('台詞にない読みの指定: ' + word.surface);
      continue;
    }
    const old = relevant.get(word.surface);
    if (old && old !== word.reading) throw new Error('読みの衝突: ' + word.surface);
    relevant.set(word.surface, word.reading);
  }
  const snapshot = [...relevant].map(([surface, reading]) => ({surface, reading}));
  const delta = snapshot.filter(word => !known.some(old => old.surface === word.surface));
  const path = reviewPath(script.videoId, script.revision);
  mkdirSync(join(path, '..'), {recursive: true});
  mkdirSync(path);
  writeJson(join(path, 'script.json'), script);
  writeJson(join(path, 'research.json'), {status: script.sourceStatus, note: script.sourceNote, sources: script.sources});
  writeJson(join(path, 'readings.json'), snapshot);
  writeJson(join(path, 'readings-delta.json'), delta);
  writeFileSync(join(path, 'channel.json'), readFileSync(join(root, 'config', 'channel.json')), {flag: 'wx'});
  const intro = script.sourceStatus === 'unavailable' ? warning + '\n\n' : '';
  const markdown = intro + '# ' + script.title + '\n\n動画ID ' + script.videoId + ' ／ 台本 ' + script.revision +
    '\n\n視聴後の行動　' + script.objective + '\n\n' +
    script.scenes.map((s, i) => '## ' + s.chapter + '｜' + s.heading + '\n\n画面\n\n' +
    s.screen.map(line => '- ' + line).join('\n') + '\n\nナレーション\n\n' + s.narration +
    (i === 0 ? '\n\n【画面】3秒OP' : '')).join('\n\n') +
    '\n\n## 公式情報の確認\n\n' + script.sourceNote + '\n\n' +
    script.sources.map(s => '- ' + s.name + ' ' + s.url + '（' + s.checked + '） ' + s.claim).join('\n') +
    '\n\n## 読み\n\n' + snapshot.map(w => '- ' + w.surface + ' → ' + w.reading).join('\n') + '\n';
  writeFileSync(join(path, 'script.md'), markdown, {flag: 'wx'});
  const files = Object.fromEntries(['channel.json', 'readings-delta.json', 'readings.json', 'research.json', 'script.json', 'script.md']
    .map(name => [name, sha(readFileSync(join(path, name)))]));
  writeJson(join(path, 'review.json'), {schemaVersion: 1, videoId: script.videoId, revision: script.revision, files});
  const reviewHash = sha(readFileSync(join(path, 'review.json')));
  const pending = join(root, 'work', 'review-' + randomUUID() + '.tmp');
  writeJson(pending, {videoId: script.videoId, revision: script.revision, reviewHash});
  renameSync(pending, join(root, 'work', 'current-review.json'));
  return {markdown, reviewHash};
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const input = process.argv[2];
  if (!input) throw new Error('使い方: npm run --silent draft -- <台本JSON>');
  const {markdown, reviewHash} = prepareReview(json(input));
  console.log(markdown + '\n台本レビュー待ち。ここで作業を終了します。\n' +
    'レビュー SHA-256 ' + reviewHash);
}
