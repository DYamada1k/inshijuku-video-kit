import {execFile, spawn} from 'node:child_process';
import {generateKeyPairSync, randomBytes, sign} from 'node:crypto';
import {existsSync, mkdtempSync, rmdirSync, unlinkSync, writeFileSync} from 'node:fs';
import {createServer} from 'node:http';
import type {IncomingMessage, ServerResponse} from 'node:http';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {root, writeJson, warning} from './common.ts';
import type {Receipt, Script} from './common.ts';
import {prepareReview} from './prepare-review.ts';
import {currentReview} from './review-choice.ts';
import {signedBytes} from './verify-approval.ts';

const host = '127.0.0.1';
const port = 46381;
const origin = 'http://' + host + ':' + port;
const url = origin + '/review';
const csrf = randomBytes(32).toString('base64url');
let active = false;
let status = '';
const esc = (value: string) => value.replaceAll('&','&amp;').replaceAll('<','&lt;')
  .replaceAll('>','&gt;').replaceAll('"','&quot;');
const textarea = (name: string, value: string, rows = 2) =>
  '<textarea name="' + name + '" rows="' + rows + '" required>' + esc(value) + '</textarea>';

function page(content: string) {
  return '<!doctype html><html lang="ja"><meta charset="utf-8"><meta name="viewport" content="width=device-width">' +
    '<title>台本確認｜院試塾</title><style>' +
    'body{font:16px/1.6 system-ui,sans-serif;background:#edf2f7;color:#172637;margin:0}' +
    'main{max-width:900px;margin:24px auto;padding:0 20px}h1,h2{line-height:1.3}' +
    'section,fieldset{background:#fff;border:1px solid #c5d2df;border-radius:10px;margin:0 0 16px;padding:16px}' +
    'label{display:block;margin:.5em 0}textarea{box-sizing:border-box;width:100%;font:inherit}' +
    'button{padding:9px 16px;border:1px solid #285581;border-radius:8px;background:#fff;color:#173958;font:inherit}' +
    'button.primary{background:#214e77;color:#fff}.notice{background:#fff8d8;padding:12px}pre{white-space:pre-wrap}' +
    '</style><main>' + content + '</main></html>';
}

function respond(res: ServerResponse, code: number, body: string) {
  res.writeHead(code, {'Content-Type':'text/html; charset=utf-8', 'Cache-Control':'no-store',
    'X-Content-Type-Options':'nosniff', 'Content-Security-Policy':"default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'"});
  res.end(page(body));
}

function show(res: ServerResponse) {
  const header = '<h1>台本確認</h1>' + (status ? '<section role="status">' + esc(status) + '</section>' : '');
  if (!existsSync(join(root, 'work', 'current-review.json'))) {
    respond(res, 200, header + '<p>台本の提出を待っています。</p><a href="/review">再読み込み</a>');
    return;
  }
  const entry = currentReview();
  const script = entry.script;
  const notice = script.sourceStatus === 'unavailable' ? '<p class="notice">' + esc(warning) + '</p>' : '';
  const sources = script.sources.map(s => '<li>' + esc(s.name + ' ' + s.url + '（' + s.checked + '） ' + s.claim) + '</li>').join('');
  const fields = script.scenes.map((scene, i) => '<fieldset><legend>場面 ' + (i + 1) + '</legend>' +
    '<label>章' + textarea('chapter-' + i, scene.chapter, 1) + '</label>' +
    '<label>見出し' + textarea('heading-' + i, scene.heading, 1) + '</label>' +
    '<label>画面に表示する内容（1行ずつ）' + textarea('screen-' + i, scene.screen.join('\n'), 3) + '</label>' +
    '<label>ナレーション' + textarea('narration-' + i, scene.narration, 4) + '</label>' +
    (i === 0 ? '<p>この場面のあとに3秒OP</p>' : '') + '</fieldset>').join('');
  const decisionDisabled = active || existsSync(join(entry.path, 'feedback.json')) ? ' disabled' : '';
  respond(res, 200, notice + header + '<p>台本版 ' + esc(script.revision) + ' · ' + esc(script.videoId) + '</p>' +
    '<form method="post" action="/review">' +
    '<input type="hidden" name="csrf" value="' + csrf + '"><input type="hidden" name="hash" value="' + entry.reviewHash + '">' +
    '<section><label>タイトル' + textarea('title', script.title, 1) + '</label>' +
    '<label>視聴後の行動' + textarea('objective', script.objective) + '</label></section>' + fields +
    '<section><h2>情報と読み</h2><p>' + esc(script.sourceNote) + '</p><ul>' + sources + '</ul><pre>' +
    esc(entry.snapshot.get('readings.json')!) + '</pre></section>' +
    '<section><button name="action" value="approve" class="primary"' + decisionDisabled + '>この版を承認して制作</button> ' +
    '<button name="action" value="save"' + (active ? ' disabled' : '') + '>編集内容を新しい版として保存</button>' +
    '<label for="feedback">修正コメント</label><textarea name="feedback" id="feedback" rows="4" maxlength="12000"></textarea>' +
    '<button formnovalidate name="action" value="feedback"' + decisionDisabled + '>レビューを保存</button></section></form>');
}

async function form(req: IncomingMessage) {
  const chunks: Buffer[] = [];
  let total = 0;
  for await (const chunk of req) {
    const bytes = Buffer.from(chunk);
    total += bytes.length;
    if (total > 1_000_000) throw new Error('入力が大きすぎます');
    chunks.push(bytes);
  }
  return new URLSearchParams(Buffer.concat(chunks).toString('utf8'));
}

function edited(script: Script, input: URLSearchParams) {
  const get = (key: string) => {
    const values = input.getAll(key);
    if (values.length !== 1) throw new Error('編集対象が一致しません: ' + key);
    return values[0].replaceAll('\r\n', '\n').trim();
  };
  const updated = {...script, title: get('title'), objective: get('objective'),
    scenes: script.scenes.map((_, i) => ({chapter:get('chapter-' + i), heading:get('heading-' + i),
      screen:get('screen-' + i).split('\n').map(line => line.trim()).filter(Boolean), narration:get('narration-' + i)}))};
  return updated;
}

function hasEdits(before: Script, after: Script) {
  return before.title !== after.title || before.objective !== after.objective || before.scenes.some((scene, i) => {
    const next = after.scenes[i];
    return scene.chapter !== next.chapter || scene.heading !== next.heading || scene.narration !== next.narration ||
      JSON.stringify(scene.screen) !== JSON.stringify(next.screen);
  });
}

function newRevision(script: Script) {
  const current = script.revision.slice(1);
  let next = Number(current) + 1;
  while (next <= 999999) {
    const revision = 'v' + String(next++).padStart(current.length, '0');
    if (!existsSync(join(root, 'work', script.videoId, revision))) return revision;
  }
  throw new Error('新しい版番号を割り当てられません');
}

function startProduction(entry: ReturnType<typeof currentReview>) {
  const {videoId, revision} = entry.script;
  const directory = mkdtempSync(join(tmpdir(), 'inshijuku-review-'));
  const publicKey = join(directory, 'public.pem');
  const receiptFile = join(directory, 'receipt.json');
  const pair = generateKeyPairSync('ed25519');
  const payload: Omit<Receipt, 'signature'> = {schemaVersion:1, videoId, revision,
    reviewHash:entry.reviewHash, actor:'local-reviewer', approvedAt:new Date().toISOString(), decision:'approved'};
  const clean = () => {
    for (const file of [receiptFile, publicKey]) if (existsSync(file)) unlinkSync(file);
    rmdirSync(directory);
  };
  try {
    writeFileSync(publicKey, pair.publicKey.export({type:'spki', format:'pem'}), {flag:'wx'});
    writeJson(receiptFile, {...payload, signature:sign(null, signedBytes(payload), pair.privateKey).toString('base64')});
    const child = spawn(process.execPath, ['scripts/render.ts',videoId,revision,receiptFile], {
      cwd:root, env:{...process.env, KIT_APPROVER_PUBLIC_KEY:publicKey}, stdio:'inherit', windowsHide:true});
    active = true;
    status = videoId + '/' + revision + ' の制作中です。再読み込みで状態を確認できます。';
    child.once('error', error => console.error(error.message));
    child.once('close', code => {
      active = false;
      status = code === 0 ? '制作が完了しました。deliverables フォルダに保存しました。'
        : '制作が停止しました。実行ログを確認し、原因を解消してから再度承認してください。';
      try { clean(); } catch (error) { console.error(error); }
    });
  } catch (error) {
    clean();
    throw error;
  }
}

const server = createServer(async (req, res) => {
  try {
    if (req.headers.host !== host + ':' + port || req.url !== '/review') {
      respond(res, 404, '<p>ページがありません。</p>');
      return;
    }
    if (req.method === 'GET') {
      show(res);
      return;
    }
    if (req.method !== 'POST' || req.headers.origin !== origin ||
        !req.headers['content-type']?.startsWith('application/x-www-form-urlencoded')) {
      respond(res, 403, '<p>確認画面から操作してください。</p>');
      return;
    }
    const input = await form(req);
    const entry = currentReview();
    if (input.get('csrf') !== csrf || input.get('hash') !== entry.reviewHash) {
      respond(res, 409, '<p>表示中の台本版が変わりました。</p><a href="/review">最新の台本を開く</a>');
      return;
    }
    if (active) throw new Error('制作が進行中です');
    const action = input.get('action');
    const feedback = join(entry.path, 'feedback.json');
    if (action === 'feedback') {
      const note = input.get('feedback')?.trim();
      if (!note || note.length > 12000) throw new Error('レビューコメントを入力してください');
      const {videoId, revision} = entry.script;
      writeJson(feedback, {videoId, revision, reviewHash:entry.reviewHash, review:note});
      status = 'レビューを保存しました。AIに修正を依頼すると、新しい版が表示されます。';
    } else if (action === 'approve' || action === 'save') {
      const updated = edited(entry.script, input);
      if (hasEdits(entry.script, updated)) {
        const readings = updated.readings.filter(word => updated.scenes.some(s => s.narration.includes(word.surface)));
        prepareReview({...updated, readings, revision:newRevision(entry.script)});
        status = '編集内容を新しい版に保存しました。確認してから承認してください。';
      } else if (action === 'approve') {
        if (existsSync(feedback)) throw new Error('この版には修正コメントがあります。新しい版を承認してください');
        startProduction(entry);
      } else {
        status = '編集内容に変更はありません。';
      }
    } else {
      throw new Error('操作を選択してください');
    }
    res.writeHead(303, {Location:'/review', 'Cache-Control':'no-store'});
    res.end();
  } catch (error) {
    respond(res, 400, '<p>' + esc(error instanceof Error ? error.message : '処理できませんでした') + '</p><a href="/review">台本確認に戻る</a>');
  }
});
server.listen(port, host, () => {
  console.log('台本確認 ' + url);
  if (process.argv.includes('--open') && process.platform === 'win32') {
    execFile('rundll32.exe', ['url.dll,FileProtocolHandler',url], {windowsHide:true}, error => {
      if (error) console.error('ブラウザーで開いてください: ' + url);
    });
  }
});
