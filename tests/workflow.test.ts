import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {generateKeyPairSync, sign} from 'node:crypto';
import {cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync} from 'node:fs';
import {randomUUID} from 'node:crypto';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import test from 'node:test';
import {read, root, warning, writeJson} from '../scripts/common.ts';
import {reviewChoice} from '../scripts/review-choice.ts';
import type {Receipt} from '../scripts/common.ts';

test('台本提出で停止し、未承認・改変・不正な署名を拒否する', async () => {
  const fixtureDir = mkdtempSync(join(tmpdir(), 'inshijuku-test-only-'));
  const artifacts = join(root, 'artifacts');
  mkdirSync(artifacts, {recursive: true});
  const sandbox = mkdtempSync(join(artifacts, 'workflow-test-'));
  for (const name of ['scripts','schemas','examples','config','package.json'])
    cpSync(join(root, name), join(sandbox, name), {recursive: true});
  const {authorize, loadReview, signedBytes} = await import(pathToFileURL(join(sandbox, 'scripts/verify-approval.ts')).href);
  const {currentReview} = await import(pathToFileURL(join(sandbox, 'scripts/review-choice.ts')).href);
  const id = 'test-' + randomUUID();
  const script = {...JSON.parse(read(join(root, 'examples/lab-visit/script.json'))), videoId: id,
    sourceStatus:'unavailable', sourceNote:'テスト用の取得不能ケース', sources: []};
  const input = join(fixtureDir, 'script.json');
  writeJson(input, script);
  const child = spawnSync(process.execPath, ['scripts/prepare-review.ts', input], {cwd: sandbox, encoding: 'utf8'});
  assert.equal(child.status, 0, child.stderr);
  assert.ok(child.stdout.startsWith(warning + '\n'));
  const entry = loadReview(id, 'v001');
  assert.equal(currentReview().reviewHash, entry.reviewHash);
  assert.deepEqual(reviewChoice(' 承認 '), {kind:'approve'});
  assert.deepEqual(reviewChoice('OPを調整'), {kind:'feedback', text:'OPを調整'});
  assert.throws(() => reviewChoice(' '), /レビューを入力/);
  assert.ok(read(join(entry.path, 'script.md')).startsWith(warning + '\n'));
  assert.ok(!existsSync(join(sandbox, 'artifacts', id)));

  // 本番承認に使えない一時テスト鍵と架空の承認データ。
  const fake = generateKeyPairSync('ed25519');
  const other = generateKeyPairSync('ed25519');
  const key = join(fixtureDir, 'test-public.pem');
  writeFileSync(key, fake.publicKey.export({type:'spki',format:'pem'}));
  process.env.KIT_APPROVER_PUBLIC_KEY = key;
  const path = join(fixtureDir, 'test-receipt.json');
  const receipt: Omit<Receipt, 'signature'> = {schemaVersion:1, videoId:id, revision:'v001',
    reviewHash:entry.reviewHash, actor:'TEST FIXTURE', approvedAt:new Date().toISOString(), decision:'approved'};
  const rejected = spawnSync(process.execPath, ['scripts/render.ts', id, 'v001', path], {cwd: sandbox, encoding: 'utf8'});
  assert.notEqual(rejected.status, 0);
  assert.ok(!existsSync(join(sandbox, 'artifacts', id)));
  writeJson(path, {...receipt, signature:sign(null, signedBytes(receipt), other.privateKey).toString('base64')});
  assert.throws(() => authorize(id, 'v001', path), /有効な人間の承認/);
  writeFileSync(path, JSON.stringify({...receipt, signature:sign(null, signedBytes(receipt), fake.privateKey).toString('base64')}));
  assert.equal(authorize(id, 'v001', path).receipt.actor, 'TEST FIXTURE');
  writeFileSync(join(entry.path, 'script.md'), readFileSync(join(entry.path, 'script.md')) + '\n改変');
  assert.throws(() => authorize(id, 'v001', path), /承認対象に変更/);
});
