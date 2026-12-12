// @harness-uid u_kw7hf3onif
import type { z } from 'zod';
import { missingFactories, type wiring } from './uiWiringPlan';
function escape(text: string) {
	return text
		.replaceAll('&', '&amp;')
		.replaceAll('<', '&lt;')
		.replaceAll('>', '&gt;')
		.replaceAll('"', '&quot;');
}
export function wiringText(plan: z.infer<typeof wiring>) {
	const rows = plan.bindings.map(
		(b) =>
			`- ${b.kind} • ${b.label} (${b.selector}) • ${b.component} / ${b.prop} → ${b.factory} / ${b.step} / ${b.port} • ${b.module}`
	);
	const states = plan.states.map(
		(s) =>
			'- ' +
			s.name +
			' • ' +
			('when' in s ? s.when + ' → ' + s.shows : 'Excluded • ' + s.notApplicable)
	);
	return [
		'',
		'## Factory ownership',
		...rows,
		...missingFactories(plan).map(
			(f) => '- Missing factory · ' + f + ' · register before assembly'
		),
		'',
		'## UI states',
		...states,
		'',
		...plan.issues.map((i) => '- Review • ' + i),
		''
	]
		.map((line) => escape(line).replace(/[\r\n]/g, ' '))
		.join('\n');
}
export function wiringSheet(plan: z.infer<typeof wiring>) {
	const e = escape;
	const cards = plan.bindings.map(
		(
			b
		) => `<article><small>${e(b.kind)}</small><h3>${e(b.label)}</h3><code>${e(b.component)} · ${e(b.prop)} · ${e(b.selector)}</code>
 <p>${e(b.factory)} → ${e(b.step)} → ${e(b.port)}</p><code>${e(b.module)}</code></article>`
	);
	const states = plan.states.map(
		(s) =>
			`<article><small>${e(s.name)}</small>${'when' in s ? `<h3>${e(s.shows)}</h3><p>${e(s.when)}</p>` : `<p>Excluded · ${e(s.notApplicable)}</p>`}</article>`
	);
	return `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'"><title>${e(plan.target)} • UI plan</title>
 <style>body{font:16px/1.45 system-ui;margin:4vw auto;padding:0 5vw;max-width:1120px;color:#182c3a;background:#f0f4f8}h1{font-size:2.3rem;margin:0 0 .25em}h2{margin:1.5em 0 .65em}h3,p{margin:.4em 0}small{color:#00746f;font-weight:700;text-transform:uppercase;letter-spacing:.08em}section{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,300px),1fr));gap:1rem}article{background:white;border-radius:.75em;padding:1.15em;overflow-wrap:anywhere;border:1px solid #d4dfe6}code{font-size:.8rem;color:#425763}aside{background:#fff3cc;padding:1rem;border-radius:.6rem;overflow-wrap:anywhere}</style>
 <main><small>UI plan · Factory ownership</small><h1>${e(plan.target)}</h1>
 ${plan.issues.length ? '<aside><strong>Needs review</strong>' + plan.issues.map((i) => '<p>' + e(i) + '</p>').join('') + '</aside>' : ''}
 ${missingFactories(plan)
		.map((f) => '<aside>Missing factory · ' + e(f) + ' · register before assembly</aside>')
		.join('')}
 <h2>Actions and data · ${cards.length}</h2><section>${cards.join('')}</section>
 <h2>UI states</h2><section>${states.join('')}</section></main></html>`;
}
