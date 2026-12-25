// @harness-uid u_p6jf2hwtj4
// Read-only report inputs. Show measured image agreement independently of the action checks.
import { readFileSync, writeFileSync } from 'node:fs';
import { relative } from 'node:path';
import { names, lookup } from './DesignFactory.hubCatalog';
import { outputFor } from './DesignFactory.layout';
const root = outputFor('Plans');
const read = (file: string) => JSON.parse(readFileSync(file, 'utf8'));
const timings = readFileSync(root + '/hub-timings.jsonl', 'utf8')
	.trim()
	.split('\n')
	.map((line) => JSON.parse(line));
const totals = { ember: 0, design: 0, plan: 0, build: 0, test: 0 };
const rows = names.map((name) => {
	const dir = outputFor(name);
	const { id, references } = lookup(name);
	const { modelMs } = read('designs/engine-pages/' + id + '.json');
	const result = read(dir + '/results.json');
	const times = timings.filter((row) => row.name === name).slice(-4);
	if (
		times.map((t) => t.stage).join(',') !== 'design,plan,build,test' ||
		times.some((t) => t.status !== 0)
	)
		throw Error('Run all stages successfully for ' + name);
	totals.ember += modelMs;
	for (const row of times) totals[row.stage as keyof typeof totals] += row.ms - (row.modelMs ?? 0);
	const path = relative(root, dir);
	const cards = references
		.map(({ file }, i) => {
			const device = i ? 'phone' : 'desktop';
			const score = Number(result.pictures[i].match);
			return `<div class="${device}"><p>${device} · ${score}% of pixels matched</p><div class="pair"><a href="${relative(root, file)}"><img loading="lazy" alt="Reference" src="${relative(root, file)}"></a><a href="${path}/${device}.png"><img loading="lazy" alt="Preview" src="${path}/${device}.png"></a></div></div>`;
		})
		.join('');
	return `<section id="${id}"><h2>${name} <small>Ember ${(modelMs / 1000).toFixed(1)}s</small></h2><a href="${path}/built.html">Open local preview ↗</a> · <a href="${path}/page.plan.json">Plan JSON</a>${cards}</section>`;
});
const html = `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Hub · Ember review</title>
<style>body{background:#181818;color:#eee;font:16px/1.5 system-ui;margin:auto;max-width:1600px;padding:24px}a{color:#ffd563}small,p{color:#bbb;font-weight:400}small{font-size:15px;margin-left:14px}nav{display:flex;gap:16px;flex-wrap:wrap}section{border-top:1px solid #444;margin-top:32px;padding:8px 0}h2{margin-bottom:4px}.pair{display:grid;grid-template-columns:1fr 1fr;gap:16px}.phone{max-width:796px}img{display:block;width:100%;outline:1px solid #414141;border-radius:10px}p{max-width:68ch}</style>
<h1>Hub design review</h1><p>Each pair shows the reference on the left and the local mock on the right. Open a picture at full size to inspect differences. Clicks stay in the preview. Visual approval is pending.</p>
<nav>${names.map((n) => `<a href="#${lookup(n).id}">${n}</a>`).join('')}</nav>${rows.join('')}</html>`;
writeFileSync(root + '/hub-review.html', html);
console.log({
	totals,
	totalMs: Object.values(totals).reduce((a, b) => a + b),
	file: root + '/hub-review.html'
});
