import {createPrivateKey, generateKeyPairSync, sign} from 'node:crypto';
import {existsSync, mkdirSync, readFileSync, writeFileSync} from 'node:fs';
import {createInterface} from 'node:readline/promises';
import {spawnSync} from 'node:child_process';
import {homedir, userInfo} from 'node:os';
import {outsideProject, root, writeJson} from './common.ts';
import {authorize, loadReview, signedBytes} from './verify-approval.ts';
import {currentReview, reviewChoice} from './review-choice.ts';
import type {Receipt} from './common.ts';
import {join} from 'node:path';

if (!process.stdin.isTTY) throw new Error('承認操作は人間が端末で対話的に行ってください');
const [mode, a, b, c] = process.argv.slice(2);
const base = outsideProject(join(process.env.KIT_APPROVAL_HOME || join(homedir(), 'inshijuku-approval'), 'author'));
const privateKeyPath = base + '.private.pem';
const publicKeyPath = base + '.public.pem';
const ui = createInterface({input: process.stdin, output: process.stdout});
function signReview(entry: ReturnType<typeof loadReview>, actor: string, keyPath: string, file: string) {
  const {videoId, revision} = entry.script;
  if (loadReview(videoId, revision).reviewHash !== entry.reviewHash) throw new Error('表示後に台本が変更されました');
  const payload: Omit<Receipt, 'signature'> = {schemaVersion: 1, videoId, revision,
    reviewHash: entry.reviewHash, actor, approvedAt: new Date().toISOString(), decision: 'approved'};
  const key = createPrivateKey(readFileSync(outsideProject(keyPath)));
  if (key.asymmetricKeyType !== 'ed25519') throw new Error('承認鍵の形式が違います');
  writeJson(outsideProject(file), {...payload, signature: sign(null, signedBytes(payload), key).toString('base64')});
}
function createKeys(path: string) {
  if (existsSync(path + '.private.pem') || existsSync(path + '.public.pem')) throw new Error('既存の承認鍵を確認してください');
  const pair = generateKeyPairSync('ed25519');
  writeFileSync(path + '.private.pem', pair.privateKey.export({type: 'pkcs8', format: 'pem'}), {flag: 'wx', mode: 0o600});
  writeFileSync(path + '.public.pem', pair.publicKey.export({type: 'spki', format: 'pem'}), {flag: 'wx'});
  console.log('承認鍵を作成しました。秘密鍵は人間だけがアクセスできる場所で管理してください。');
}
try {
  if (mode === 'setup' || (mode === 'keygen' && a)) {
    const keyBase = a ? outsideProject(a) : base;
    if (mode === 'setup' && existsSync(privateKeyPath) && existsSync(publicKeyPath)) {
      console.log('既存の承認鍵を使用します。');
    } else {
      const consent = await ui.question('制作環境の外に承認鍵を発行します。続ける場合は KEYGEN と入力: ');
      if (consent !== 'KEYGEN') throw new Error('鍵の発行を終了しました');
      mkdirSync(join(keyBase, '..'), {recursive: true, mode: 0o700});
      createKeys(keyBase);
    }
  } else if (mode === 'review') {
    const entry = currentReview();
    const {videoId, revision} = entry.script;
    const feedback = join(entry.path, 'feedback.json');
    if (existsSync(feedback)) throw new Error('この版はレビュー済みです。AIが修正した新しい版を確認してください');
    console.log(entry.snapshot.get('script.md'));
    console.log('対象 ' + videoId + '/' + revision + '　SHA-256 ' + entry.reviewHash);
    const choice = reviewChoice(await ui.question('「承認」か、修正したい点を入力: '));
    if (currentReview().reviewHash !== entry.reviewHash) throw new Error('表示後に提出版が変わりました。再度、レビュー画面を開いてください');
    if (choice.kind === 'feedback') {
      writeJson(feedback, {videoId, revision, reviewHash: entry.reviewHash, review: choice.text});
      console.log('レビューを保存しました。台本は修正待ちです。\n' + feedback);
    } else {
      const file = join(base, '..', videoId + '-' + revision + '-' + entry.reviewHash + '.json');
      if (!existsSync(file)) signReview(entry, userInfo().username.slice(0, 100) || '担当者', privateKeyPath, file);
      process.env.KIT_APPROVER_PUBLIC_KEY = publicKeyPath;
      authorize(videoId, revision, file);
      const env = {...process.env};
      delete env.KIT_APPROVER_PRIVATE_KEY;
      ui.close();
      const child = spawnSync(process.execPath, ['scripts/render.ts', videoId, revision, file],
        {cwd: root, env, stdio: 'inherit', windowsHide: true});
      if (child.status !== 0) throw new Error(child.error?.message ?? '制作を完了できませんでした。原因を解消してレビュー画面から再実行できます。');
    }
  } else if (mode === 'sign' && a && b && c) {
    const entry = loadReview(a, b);
    const keyPath = process.env.KIT_APPROVER_PRIVATE_KEY;
    if (!keyPath) throw new Error('KIT_APPROVER_PRIVATE_KEY を人間用の端末で設定してください');
    console.log(entry.snapshot.get('script.md'));
    console.log('対象 ' + a + '/' + b + '　SHA-256 ' + entry.reviewHash);
    const actor = (await ui.question('承認者の表示名: ')).trim();
    const consent = await ui.question('この版を承認する場合は SHA-256 の先頭12文字を入力: ');
    if (!actor || actor.length > 100 || consent !== entry.reviewHash.slice(0, 12) || loadReview(a, b).reviewHash !== entry.reviewHash)
      throw new Error('承認できません。対象と入力を確認してください');
    signReview(entry, actor, keyPath, c);
    console.log('承認ファイルを保存しました。');
  } else {
    throw new Error('READMEの人間による承認手順を参照してください');
  }
} finally {
  ui.close();
}
