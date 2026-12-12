// @harness-uid u_kw7hf3onif
import type { z } from 'zod';
import { componentMappings, missingFactories, type wiring } from './uiWiringPlan';

function escape(text: string) {
	return text
		.replaceAll('&', '&amp;')
		.replaceAll('<', '&lt;')
		.replaceAll('>', '&gt;')
		.replaceAll('"', '&quot;');
}

function reviewSummary(plan: z.infer<typeof wiring>) {
	const gaps = missingFactories(plan);
	const components = plan.components ?? componentMappings(plan);
	let status = 'Ready for assembly';
	if (plan.issues.length) status = 'Needs review';
	else if (gaps.length) status = 'Missing factories';
	return {
		kind: plan.kind ?? 'page',
		components: components.length,
		bindings: plan.bindings.length,
		missing: gaps.length,
		issues: plan.issues.length,
		status
	};
}

export function wiringText(plan: z.infer<typeof wiring>) {
	const summary = reviewSummary(plan);
	const wiringRows = plan.bindings.map((b) => {
		const missing = !b.moduleSha256 || !b.definitionSha256 ? ' [missing factory]' : '';
		return `- ${b.component} -> ${b.kind}: ${b.label} (${b.prop}) -> ${b.factory}.${b.step} (${b.port})${missing}`;
	});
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
		'## Wiring',
		`- Review • ${summary.status} • kind: ${summary.kind} • components: ${summary.components} • bindings: ${summary.bindings} • missing factories: ${summary.missing}`,
		...wiringRows,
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

function wiringPanelHtml(plan: z.infer<typeof wiring>) {
	const e = escape;
	const byComponent = new Map<string, z.infer<typeof wiring>['bindings']>();
	for (const b of plan.bindings) {
		const list = byComponent.get(b.component) ?? [];
		list.push(b);
		byComponent.set(b.component, list);
	}
	if (!byComponent.size) return '<p>No actions or fields mapped yet.</p>';
	return [...byComponent.entries()]
		.map(([comp, list]) => {
			const items = list
				.map((b) => {
					const missing = !b.moduleSha256 || !b.definitionSha256;
					const badge = missing ? ' <mark>Missing factory</mark>' : '';
					return `<li><strong>${e(b.kind)}</strong> ${e(b.label)} (<code>${e(b.prop)}</code>) → <code>${e(b.factory)}.${e(b.step)}</code> <span>(${e(b.port)})</span>${badge}</li>`;
				})
				.join('');
			return `<div class="wiring-group"><h3>${e(comp)}</h3><ul>${items}</ul></div>`;
		})
		.join('');
}

export function wiringSheet(plan: z.infer<typeof wiring>) {
	const e = escape;
	const summary = reviewSummary(plan);
	const reviewRow = `<div class="review-row" data-wiring-review><span><strong>Review</strong> · ${e(summary.status)}</span><span>Kind: ${e(summary.kind)}</span><span>Components: ${summary.components}</span><span>Bindings: ${summary.bindings}</span><span>Missing factories: ${summary.missing}</span></div>`;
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
 <style>body{font:16px/1.45 system-ui;margin:4vw auto;padding:0 5vw;max-width:1120px;color:#182c3a;background:#f0f4f8}h1{font-size:2.3rem;margin:0 0 .25em}h2{margin:1.5em 0 .65em}h3,p{margin:.4em 0}small{color:#00746f;font-weight:700;text-transform:uppercase;letter-spacing:.08em}section{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,300px),1fr));gap:1rem}article,.wiring-panel{background:white;border-radius:.75em;padding:1.15em;overflow-wrap:anywhere;border:1px solid #d4dfe6}code{font-size:.8rem;color:#425763}aside{background:#fff3cc;padding:1rem;border-radius:.6rem;overflow-wrap:anywhere}.review-row{display:flex;flex-wrap:wrap;gap:.5rem 1.25rem;background:#e4eef4;padding:.75rem 1rem;border-radius:.6rem;margin:1rem 0;font-size:.9rem}.wiring-group ul{margin:.4rem 0 0;padding-left:1.2rem}.wiring-group li{margin:.35rem 0}mark{background:#fff3cc;color:#6b4600;padding:.1rem .4rem;border-radius:.3rem;font-size:.8rem}</style>
 <main><small>UI plan · Factory ownership</small><h1>${e(plan.target)}</h1>
 ${reviewRow}
 ${plan.issues.length ? '<aside><strong>Needs review</strong>' + plan.issues.map((i) => '<p>' + e(i) + '</p>').join('') + '</aside>' : ''}
 ${missingFactories(plan)
		.map((f) => '<aside>Missing factory · ' + e(f) + ' · register before assembly</aside>')
		.join('')}
 <h2>Wiring</h2><div class="wiring-panel" data-wiring-panel>${wiringPanelHtml(plan)}</div>
 <h2>Actions and data · ${cards.length}</h2><section>${cards.join('')}</section>
 <h2>UI states</h2><section>${states.join('')}</section></main></html>`;
}
