import {renameSync, unlinkSync} from 'node:fs';
import {randomUUID} from 'node:crypto';
import {join} from 'node:path';
import {checked, json, root, writeJson} from './common.ts';
import type {Reading} from './common.ts';
import {voice} from './environment.ts';

const katakana = (text: string) => text.normalize('NFKC')
  .replace(/[ぁ-ゖ]/g, c => String.fromCharCode(c.charCodeAt(0) + 96));
const normal = (text: string) => katakana(text)
  .replace(/([コゴソゾトドノホボポモヨョロヲオォ])ウ/g, '$1オ')
  .replace(/([ケゲセゼテデネヘベペメレエェ])イ/g, '$1エ')
  .replace(/([コゴソゾトドノホボポモヨョロヲオォ])ー/g, '$1オ')
  .replace(/([ケゲセゼテデネヘベペメレエェ])ー/g, '$1エ')
  .replace(/([カガサザタダナハバパマヤャラワアァ])ー/g, '$1ア')
  .replace(/([キギシジチヂニヒビピミリイィ])ー/g, '$1イ')
  .replace(/([クグスズツヅヌフブプムユュルウゥ])ー/g, '$1ウ');
type Query = {
  accent_phrases: {moras: {text: string}[]}[];
  outputSamplingRate: number; outputStereo: boolean;
};
export async function speech(text: string, entries: Reading[], speaker: number) {
  const query = (line: string) => voice('/audio_query?' + new URLSearchParams({text: line, speaker: String(speaker)}), {method:'POST'})
    .then(response => response.json()) as Promise<Query>;
  const terms = entries.filter(entry => text.includes(entry.surface));
  const reading = (q: Query) => q.accent_phrases.flatMap(p => p.moras.map(m => m.text)).join('');
  const mismatch = (q: Query) => terms.filter(t =>
    normal(reading(q)).split(normal(t.reading)).length < text.split(t.surface).length);
  const original = await query(text);
  const fixes = mismatch(original).sort((a,b) => b.surface.length - a.surface.length);
  const voiced = fixes.reduce((line, item) => line.replaceAll(item.surface, katakana(item.reading)), text);
  const final = fixes.length ? await query(voiced) : original;
  const errors = mismatch(final);
  if (errors.length) throw new Error('読みを確認できません: ' + errors.map(e => e.surface).join('、') + ' ／ ' + text);
  final.outputSamplingRate = 48000;
  final.outputStereo = false;
  const synthesis = await voice('/synthesis?speaker=' + speaker, {
    method: 'POST', body: JSON.stringify(final), headers: {'Content-Type':'application/json'},
  });
  return {wav: Buffer.from(await synthesis.arrayBuffer()), before: reading(original), after: reading(final),
    corrected: fixes.map(fix => fix.surface)};
}

export function mergeReadings(entries: Reading[]) {
  const file = join(root, 'config', 'readings.json');
  const lock = file + '.lock';
  writeJson(lock, {processId: process.pid});
  let temporary: string | undefined;
  try {
    const existing = checked<Reading[]>('readings', json(file));
    const additions: Reading[] = [];
    for (const entry of entries) {
      const prior = existing.find(word => word.surface === entry.surface);
      if (prior && prior.reading !== entry.reading) throw new Error('共通読みとの衝突: ' + entry.surface);
      if (!prior) {
        existing.push(entry);
        additions.push(entry);
      }
    }
    if (additions.length) {
      temporary = file + '.' + randomUUID() + '.tmp';
      writeJson(temporary, existing);
      renameSync(temporary, file);
      temporary = undefined;
    }
    return additions;
  } finally {
    if (temporary) unlinkSync(temporary);
    unlinkSync(lock);
  }
}
