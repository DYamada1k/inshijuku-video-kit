import puppeteer from 'puppeteer-core';
import {copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync} from 'node:fs';
import {randomUUID} from 'node:crypto';
import {join} from 'node:path';
import {checked, csvTime, read, root, run, sha, writeJson} from './common.ts';
import type {Channel, Reading, Scene} from './common.ts';
import {authorize} from './verify-approval.ts';
import {verifyVideo} from './verify-video.ts';
import {checkLocal, voice} from './environment.ts';
import {mergeReadings, speech} from './voice.ts';

const [id, revision, receiptFile] = process.argv.slice(2);
if (!id || !revision || !receiptFile) throw new Error('使い方: npm run production -- <動画ID> <台本版> <承認ファイル>');
const {script, receipt, snapshot} = authorize(id, revision, receiptFile);
const config: Channel = JSON.parse(snapshot.get('channel.json')!);
if (config.id !== 'inshi-juku' || config.template !== 'practical-guide' ||
    config.width !== 1920 || config.height !== 1080 || config.fps !== 24 ||
    config.speaker !== 2 || config.openingSeconds !== 3)
  throw new Error('この版で対応する形式は院試塾の横1080p・24fps・四国めたん・3秒OPです');
const {fps, width, height, speaker, voiceCredit} = config;
const targetBase = join(root, 'deliverables', config.id, 'videos', id);
const target = join(targetBase, revision);
if (existsSync(target)) throw new Error('この納品版はすでに存在します');
const tools = checkLocal();
const voicevox = await (await voice('/version')).json();
const readings = checked<Reading[]>('readings', JSON.parse(snapshot.get('readings.json')!));
const attempt = join(root, 'artifacts', id, revision + '-' + randomUUID());
mkdirSync(attempt, {recursive: true});
console.log('制作試行 ' + attempt);
const template = join(root, 'templates', config.template);
const css = read(join(template, 'design.css'));
const sceneTemplate = read(join(template, 'scene.html'));
const openingTemplate = read(join(template, 'opening.html'));
const esc = (s: string) => s.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
const html = (body: string) => '<!doctype html><html lang="ja"><meta charset="utf-8"><style>' + css + '</style><body>' + body + '</body></html>';
function templateFor(scene: Scene | null) {
  if (!scene) return openingTemplate.replace('{{title}}', () => esc(script.title));
  const values: Record<string,string> = {chapter: esc(scene.chapter), heading: esc(scene.heading),
    list: scene.screen.map(line => '<li>' + esc(line) + '</li>').join('')};
  return sceneTemplate.replace(/{{(chapter|heading|list)}}/g, (_, key) => values[key]);
}
const scenes: (Scene | null)[] = [script.scenes[0], null, ...script.scenes.slice(1)];
const browser = await puppeteer.launch({executablePath: tools.chrome, headless: true, pipe: true,
  defaultViewport: {width, height}, args: ['--disable-background-networking']});
let chromeVersion = '';
try {
  chromeVersion = await browser.version();
  const page = await browser.newPage();
  await page.setOfflineMode(true);
  for (const [i, scene] of scenes.entries()) {
    await page.setContent(html(templateFor(scene)), {waitUntil: 'domcontentloaded'});
    const isValid = await page.evaluate(async () => {
      await document.fonts.ready;
      const box = document.querySelector('main')!;
      return box.scrollHeight <= box.clientHeight + 1 && box.scrollWidth <= box.clientWidth + 1;
    });
    if (!isValid) throw new Error('画面の文章が収まりません。シーン ' + (i + 1) + ' の文字量を見直してください');
    await page.screenshot({path: join(attempt, 'card-' + i + '.png')});
  }
} finally {
  await browser.close();
}

const style = `[Script Info]
ScriptType: v4.00+
PlayResX: 1920
PlayResY: 1080
WrapStyle: 2
[V4+ Styles]
Format: Name,Fontname,Fontsize,PrimaryColour,SecondaryColour,OutlineColour,BackColour,Bold,Italic,Underline,StrikeOut,ScaleX,ScaleY,Spacing,Angle,BorderStyle,Outline,Shadow,Alignment,MarginL,MarginR,MarginV,Encoding
Style: Subtitle,Meiryo,35,&H00FFFFFF,&H00FFFFFF,&H00221610,&H00221610,-1,0,0,0,100,100,0,0,3,8,0,2,72,72,39,1
[Events]
Format: Layer,Start,End,Style,Name,MarginL,MarginR,MarginV,Effect,Text
`;
function wrap(line: string) {
  return Array.from(line.replace(/[\r\n]+/g, ' ')).reduce<string[]>((chunks, char) => {
    const index = chunks.length - 1;
    if (index < 0 || chunks[index].length >= 40) chunks.push(char);
    else chunks[index] += char;
    return chunks;
  }, []);
}
function assTime(n: number) {
  return csvTime(n / fps).slice(1, -1).replace(',', '.');
}
const sampleBytes = 48000 * 2 / fps;
const timeline: {text: string[]; from: number; to: number}[] = [];
const parts: string[] = [];
const pcm: Buffer[] = [];
const checks: unknown[] = [];
let frame = 0;
for (const [i, scene] of scenes.entries()) {
  const filters = ['fade=t=in:st=0:d=0.16'];
  let frames = config.openingSeconds * fps;
  if (scene) {
    const audio = await speech(scene.narration, readings, speaker);
    writeFileSync(join(attempt, 'voice-' + i + '.wav'), audio.wav, {flag:'wx'});
    run('ffmpeg', ['-n','-v','error','-i','voice-' + i + '.wav','-ar','48000','-ac','1','-f','s16le','voice-' + i + '.pcm'], attempt);
    const raw = readFileSync(join(attempt, 'voice-' + i + '.pcm'));
    if (!raw.length || raw.length % 2 || raw.length > sampleBytes * fps * 90) throw new Error('音声の長さが範囲外です');
    const voiceFrames = Math.ceil(raw.length / sampleBytes);
    frames = voiceFrames + 12;
    timeline.push({text: wrap(scene.narration), from: frame + 4, to: frame + 4 + voiceFrames});
    const subtitle = timeline.at(-1)!.text.map(line => line.replaceAll('\\','＼').replaceAll('{','｛').replaceAll('}','｝')).join('\\N');
    writeFileSync(join(attempt, 'sub-' + i + '.ass'),
      style + 'Dialogue: 0,' + assTime(4) + ',' + assTime(4 + voiceFrames) + ',Subtitle,,0,0,0,,' + subtitle + '\n',
      {flag:'wx'});
    filters.push('ass=sub-' + i + '.ass');
    pcm.push(Buffer.alloc(4 * sampleBytes), raw, Buffer.alloc((frames - 4) * sampleBytes - raw.length));
    checks.push({scene: i, text: scene.narration, before: audio.before, after: audio.after, corrected: audio.corrected});
  } else {
    pcm.push(Buffer.alloc(frames * sampleBytes));
  }
  const output = 'part-' + i + '.mp4';
  run('ffmpeg', ['-n','-v','error','-framerate',String(fps),'-loop','1','-i','card-' + i + '.png',
    '-filter_threads','2','-vf',filters.join(','),'-frames:v',String(frames),
    '-c:v','libx264','-threads','3','-preset','veryfast','-crf','18','-pix_fmt','yuv420p','-bf','0',output], attempt);
  parts.push(output);
  frame += frames;
  console.log((i + 1) + '/' + scenes.length + ' 場面');
}
writeJson(join(attempt, 'reading-checks.json'), checks);
writeFileSync(join(attempt, 'parts.txt'), parts.map(name => "file '" + name + "'").join('\n') + '\n', {flag:'wx'});
writeFileSync(join(attempt, 'narration.pcm'), Buffer.concat(pcm), {flag:'wx'});
run('ffmpeg', ['-n','-v','error','-f','concat','-safe','1','-i','parts.txt','-f','s16le','-ar','48000','-ac','1',
  '-i','narration.pcm','-map','0:v:0','-map','1:a:0','-c:v','copy','-c:a','aac','-b:a','160k','-movflags','+faststart','video.mp4'], attempt);
const verification = verifyVideo(join(attempt, 'video.mp4'), config, frame);
const durationInTarget = verification.durationSeconds >= config.targetSeconds[0] &&
  verification.durationSeconds <= config.targetSeconds[1];
if (!durationInTarget && !id.startsWith('sample-'))
  console.warn('実尺 ' + verification.durationSeconds.toFixed(1) + ' 秒。目安 ' + config.targetSeconds.join('〜') + ' 秒との差を確認してください。');
const fmt = (frames: number) => csvTime(frames / fps);
writeFileSync(join(attempt, 'captions.srt'), timeline.map((caption, i) =>
  [i + 1, fmt(caption.from) + ' --> ' + fmt(caption.to), ...caption.text].join('\n')).join('\n\n') + '\n', {flag:'wx'});
writeFileSync(join(attempt, 'transcript.txt'), script.scenes.map(s => s.chapter + '\n' + s.narration).join('\n\n') + '\n', {flag:'wx'});
writeFileSync(join(attempt, 'title.txt'), script.title + '\n', {flag:'wx'});
writeFileSync(join(attempt, 'description.txt'), script.objective + '\n\n院試塾 ' + config.website + '\n\n' +
  script.sources.map(s => s.name + ' ' + s.url).join('\n') + '\n\n' + voiceCredit + '\n', {flag:'wx'});
run('ffmpeg', ['-n','-v','error','-i','card-0.png','-vf','scale=1280:720','-frames:v','1','thumbnail.png'], attempt);
const additions = mergeReadings(readings);
const {chrome: _chromePath, ...versions} = tools;
writeJson(join(attempt, 'verification.json'), {
  ...verification, targetSeconds: config.targetSeconds, durationInTarget,
  openingFrames: config.openingSeconds * fps, captions: timeline.length,
  reviewHash: receipt.reviewHash, addedReadings: additions, tools: {...versions, voicevox, chrome: chromeVersion},
});
mkdirSync(targetBase, {recursive: true});
mkdirSync(target);
const names = ['video.mp4','thumbnail.png','captions.srt','transcript.txt','title.txt','description.txt','verification.json'];
const hashes = names.map(name => {
  const source = join(attempt, name);
  const destination = join(target, name);
  copyFileSync(source, destination);
  const digest = sha(readFileSync(destination));
  if (digest !== sha(readFileSync(source))) throw new Error('納品コピーが一致しません: ' + name);
  return digest + '  ' + name;
});
writeFileSync(join(target, 'checksums.sha256'), hashes.join('\n') + '\n', {flag:'wx'});
console.log('納品先 ' + target);
