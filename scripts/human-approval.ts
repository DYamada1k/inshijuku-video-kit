import {createPrivateKey, generateKeyPairSync, sign} from 'node:crypto';
import {readFileSync, writeFileSync} from 'node:fs';
import {createInterface} from 'node:readline/promises';
import {outsideProject, read, writeJson} from './common.ts';
import {loadReview, signedBytes} from './verify-approval.ts';
import type {Receipt} from './common.ts';
import {join} from 'node:path';

if (!process.stdin.isTTY) throw new Error('承認操作は人間が端末で対話的に行ってください');
const [mode, a, b, c] = process.argv.slice(2);
if (!a) throw new Error('READMEの人間による承認手順を参照してください');
const ui = createInterface({input: process.stdin, output: process.stdout});
try {
  if (mode === 'keygen') {
    const base = outsideProject(a);
    const consent = await ui.question('制作環境の外に承認鍵を発行します。続ける場合は KEYGEN と入力: ');
    if (consent !== 'KEYGEN') throw new Error('鍵の発行を終了しました');
    const pair = generateKeyPairSync('ed25519');
    writeFileSync(base + '.private.pem', pair.privateKey.export({type: 'pkcs8', format: 'pem'}), {flag: 'wx', mode: 0o600});
    writeFileSync(base + '.public.pem', pair.publicKey.export({type: 'spki', format: 'pem'}), {flag: 'wx'});
    console.log('承認鍵を作成しました。秘密鍵は人間だけがアクセスできる場所で管理してください。');
  } else if (mode === 'sign' && b && c) {
    const entry = loadReview(a, b);
    const keyPath = process.env.KIT_APPROVER_PRIVATE_KEY;
    if (!keyPath) throw new Error('KIT_APPROVER_PRIVATE_KEY を人間用の端末で設定してください');
    console.log(read(join(entry.path, 'script.md')));
    console.log('対象 ' + a + '/' + b + '　SHA-256 ' + entry.reviewHash);
    const actor = (await ui.question('承認者の表示名: ')).trim();
    const consent = await ui.question('この版を承認する場合は SHA-256 の先頭12文字を入力: ');
    if (!actor || actor.length > 100 || consent !== entry.reviewHash.slice(0, 12) || loadReview(a, b).reviewHash !== entry.reviewHash)
      throw new Error('承認できません。対象と入力を確認してください');
    const payload: Omit<Receipt, 'signature'> = {schemaVersion: 1, videoId: a, revision: b,
      reviewHash: entry.reviewHash, actor, approvedAt: new Date().toISOString(), decision: 'approved'};
    const key = createPrivateKey(readFileSync(outsideProject(keyPath)));
    if (key.asymmetricKeyType !== 'ed25519') throw new Error('承認鍵の形式が違います');
    writeJson(outsideProject(c), {...payload, signature: sign(null, signedBytes(payload), key).toString('base64')});
    console.log('承認ファイルを保存しました。');
  } else {
    throw new Error('READMEの人間による承認手順を参照してください');
  }
} finally {
  ui.close();
}
