import {createPublicKey, verify} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {checked, json, outsideProject, reviewPath, sha} from './common.ts';
import type {Receipt, Script} from './common.ts';

export const signedBytes = (r: Omit<Receipt, 'signature'>) => Buffer.from(JSON.stringify([
  r.schemaVersion, r.videoId, r.revision, r.reviewHash, r.actor, r.approvedAt, r.decision
]));
const reviewed = ['channel.json', 'readings-delta.json', 'readings.json', 'research.json', 'script.json', 'script.md'];
export function loadReview(videoId: string, revision: string) {
  const path = reviewPath(videoId, revision);
  const raw = readFileSync(join(path, 'review.json'));
  const {files, ...header} = JSON.parse(raw.toString('utf8'));
  if (header.schemaVersion !== 1 || header.videoId !== videoId || header.revision !== revision ||
      Object.keys(header).length !== 3 || !files || Object.keys(files).sort().join('|') !== reviewed.join('|'))
    throw new Error('レビュー対象の一覧が不正です');
  const snapshot = new Map(reviewed.map(name => {
    const bytes = readFileSync(join(path, name));
    if (files[name] !== sha(bytes)) throw new Error('承認対象に変更があります: ' + name);
    return [name, bytes.toString('utf8')];
  }));
  const script = checked<Script>('script', JSON.parse(snapshot.get('script.json')!));
  if (script.videoId !== videoId || script.revision !== revision) throw new Error('台本版が一致しません');
  return {path, reviewHash: sha(raw), script, snapshot};
}
export function authorize(videoId: string, revision: string, receiptPath: string) {
  const keyPath = process.env.KIT_APPROVER_PUBLIC_KEY;
  if (!keyPath) throw new Error('信頼する承認者の公開鍵を KIT_APPROVER_PUBLIC_KEY に指定してください');
  const entry = loadReview(videoId, revision);
  const receipt = checked<Receipt>('receipt', json(receiptPath));
  const key = createPublicKey(readFileSync(outsideProject(keyPath)));
  if (receipt.videoId !== videoId || receipt.revision !== revision || receipt.reviewHash !== entry.reviewHash ||
      !Number.isFinite(Date.parse(receipt.approvedAt)) || key.asymmetricKeyType !== 'ed25519' ||
      !verify(null, signedBytes(receipt), key, Buffer.from(receipt.signature, 'base64')))
    throw new Error('有効な人間の承認を確認できません');
  return {...entry, receipt};
}
