#!/usr/bin/env node
/**
 * Measures visa detection against real postings labelled by reading them (visa-labels.jsonl).
 *   npm run eval:visa -w @copilot/shared             scores both halves
 *   npm run eval:visa -w @copilot/shared -- --errors lists the mistakes in the tuning half
 *   npm run eval:visa -w @copilot/shared -- --write  saves results.json, which the product's accuracy page shows
 * Exits with an error when the held-out half falls below the floor, or when results.json is out of date.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';

const { assessVisa } = createRequire(import.meta.url)('../dist/visa.js');
const FLOOR = { sponsors: { precision: 0.9, recall: 0.75 }, refuses: { precision: 0.95, recall: 0.88 } };
const AS_LABEL = { SPONSORS: 'sponsors', LIKELY: 'sponsors', NO_SPONSORSHIP: 'refuses', UNKNOWN: 'silent' };

const rows = readFileSync(new URL('visa-labels.jsonl', import.meta.url), 'utf8')
  .trim()
  .split('\n')
  .map((l) => JSON.parse(l))
  .filter((r) => r.label !== 'ambiguous')
  .map((r) => ({ ...r, predicted: AS_LABEL[assessVisa(r.text).status] }));

const pct = (x) => `${(100 * x).toFixed(1)}%`;
const ratio = (a, b) => (b ? a / b : 1);
let failed = false;
const results = {};

for (const split of ['dev', 'test']) {
  const set = rows.filter((r) => r.split === split);
  const right = set.filter((r) => r.label === r.predicted).length;
  results[split] = { postings: set.length, correct: right, labels: {} };
  console.log(`\n${split === 'dev' ? 'Tuning half' : 'Held-out half'}: ${set.length} postings, ${pct(right / set.length)} correct`);
  for (const label of ['sponsors', 'refuses', 'silent']) {
    const hit = set.filter((r) => r.label === label && r.predicted === label).length;
    const precision = ratio(hit, set.filter((r) => r.predicted === label).length);
    const recall = ratio(hit, set.filter((r) => r.label === label).length);
    console.log(`  ${label.padEnd(9)} precision ${pct(precision).padStart(6)}   recall ${pct(recall).padStart(6)}   (${set.filter((r) => r.label === label).length} labelled)`);
    results[split].labels[label] = { labelled: set.filter((r) => r.label === label).length, precision: +precision.toFixed(3), recall: +recall.toFixed(3) };
    const floor = split === 'test' && FLOOR[label];
    if (floor && (precision < floor.precision || recall < floor.recall)) {
      console.error(`  ✖ below the floor for "${label}" (precision ${pct(floor.precision)}, recall ${pct(floor.recall)})`);
      failed = true;
    }
  }
  // The costly mistake: sending someone to an employer who has said no.
  const wrongWay = set.filter((r) => r.label === 'refuses' && r.predicted === 'sponsors').length;
  results[split].refusalsShownAsSponsoring = wrongWay;
  console.log(`  refusals shown as sponsoring: ${wrongWay}`);
}

if (process.argv.includes('--errors')) {
  for (const r of rows) if (r.split === 'dev' && r.label !== r.predicted) console.log(`\n[${r.label} → ${r.predicted}] ${r.company}\n  ${r.text.slice(0, 420).replace(/\n/g, '\n  ')}`);
}
const file = new URL('results.json', import.meta.url);
const json = `${JSON.stringify(results, null, 2)}\n`;
if (process.argv.includes('--write')) writeFileSync(file, json);
else if (readFileSync(file, 'utf8').replace(/\r\n/g, '\n') !== json) {
  console.error('\n✖ results.json is out of date. Run with --write and commit it.');
  failed = true;
}
process.exit(failed ? 1 : 0);
