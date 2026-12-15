// @harness-uid u_kw7hf3onif
import { join } from 'node:path';
import type { z } from 'zod';
import type { FactoryRunConfig, FactoryRunContext } from './factoryRunRunner.types';
import { runArtifacts } from './factoryRunCommit';
import { shootSheetPng } from './factoryPlanTable';
import { bindingModule } from './uiWiringBinding';
import { annotatedViewsHtml, CALLOUT_CSS, statesSectionHtml } from './uiWiringCalloutHtml';
import { componentMappings, missingFactories, type wiring } from './uiWiringPlan';
import { digest } from './uiWiringRegistry';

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
		model: plan.model ?? 'unknown',
		components: components.length,
		bindings: plan.bindings.length,
		views: plan.views?.length ?? 0,
		missing: gaps.length,
		issues: plan.issues.length,
		status
	};
}

export function wiringText(plan: z.infer<typeof wiring>) {
	const summary = reviewSummary(plan);
	const wiringRows = plan.bindings.map((b) => {
		const api = b.apiRequest ?? 'local only';
		const missing =
			b.ownership !== 'new' && b.factory !== 'route' && (!b.moduleSha256 || !b.definitionSha256)
				? ' [missing factory]'
				: '';
		if (b.kind === 'route') {
			const dest = b.factory !== 'route' ? ` -> ${b.factory}.${b.step}` : '';
			return `- ${b.component} -> route: ${b.label} (${b.prop}) -> route ${b.route ?? b.step}${dest} (${api})${missing}`;
		}
		return `- ${b.component} -> ${b.kind}: ${b.label} (${b.prop}) -> ${b.factory}.${b.step} (${b.port}) [${api}]${missing}`;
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
		`- Review • ${summary.status} • kind: ${summary.kind} • model: ${summary.model} • components: ${summary.components} • bindings: ${summary.bindings} • views: ${summary.views} • missing factories: ${summary.missing}`,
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

function apiByFactoryHtml(plan: z.infer<typeof wiring>) {
	const e = escape;
	const byFac = new Map<string, Set<string>>();
	for (const b of plan.bindings) {
		if (b.factory === 'route') continue;
		const set = byFac.get(b.factory) ?? new Set<string>();
		set.add(`${b.step} → ${b.apiRequest ?? 'local only'}`);
		byFac.set(b.factory, set);
	}
	if (!byFac.size) return '';
	const groups = [...byFac.entries()]
		.map(
			([fac, steps]) =>
				`<li><strong>${e(fac)}</strong>: ${[...steps].map((s) => `<code>${e(s)}</code>`).join(', ')}</li>`
		)
		.join('');
	return `<div class="wiring-group" data-api-by-factory><h3>API requests by factory</h3><ul>${groups}</ul></div>`;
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
	const compHtml = [...byComponent.entries()]
		.map(([comp, list]) => {
			const items = list
				.map((b) => {
					const api = b.apiRequest ?? 'local only';
					const missing =
						b.ownership !== 'new' &&
						b.factory !== 'route' &&
						(!b.moduleSha256 || !b.definitionSha256);
					const badge = missing ? ' <mark>Missing factory</mark>' : '';
					if (b.kind === 'route') {
						const dest = b.factory !== 'route' ? ` → ${b.factory}.${b.step}` : '';
						return `<li><strong>route</strong> ${e(b.label)} (<code>${e(b.prop)}</code>) → <code>route ${e(b.route ?? b.step)}${e(dest)}</code> <code>(${e(api)})</code>${badge}</li>`;
					}
					const kindLabel = b.kind === 'field' ? 'data' : b.kind;
					return `<li><strong>${e(kindLabel)}</strong> ${e(b.label)} (<code>${e(b.prop)}</code>) → <code>${e(b.factory)}.${e(b.step)}</code> <span>(${e(b.port)})</span> <code>(${e(api)})</code>${badge}</li>`;
				})
				.join('');
			return `<div class="wiring-group"><h3>${e(comp)}</h3><ul>${items}</ul></div>`;
		})
		.join('');
	return compHtml + apiByFactoryHtml(plan);
}

export function wiringSheet(plan: z.infer<typeof wiring>) {
	const e = escape;
	const summary = reviewSummary(plan);
	const reviewRow = `<div class="review-row" data-wiring-review><span><strong>Review</strong> · ${e(summary.status)}</span><span>Kind: ${e(summary.kind)}</span><span data-plan-model>Model: ${e(summary.model)}</span><span>Components: ${summary.components}</span><span>Bindings: ${summary.bindings}</span><span>Missing factories: ${summary.missing}</span></div>`;
	const cards = plan.bindings.map((b) => {
		const api = b.apiRequest ?? 'local only';
		if (b.kind === 'route') {
			const dest = b.factory !== 'route' ? ` → ${b.factory}.${b.step}` : '';
			return `<article><small>route</small><h3>${e(b.label)}</h3><code>${e(b.component)} · ${e(b.prop)} · ${e(b.selector)}</code><p>route ${e(b.route ?? b.step)}${e(dest)}</p><code>API: ${e(api)}</code></article>`;
		}
		return `<article><small>${e(b.kind === 'field' ? 'data' : b.kind)}</small><h3>${e(b.label)}</h3><code>${e(b.component)} · ${e(b.prop)} · ${e(b.selector)}</code>
 <p>${e(b.factory)} → ${e(b.step)} → ${e(b.port)}</p><code>API: ${e(api)} · ${e(b.module)}</code></article>`;
	});
	const statesHtml = statesSectionHtml(plan.states, plan.stateThumbnails);
	return `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; img-src data:"><title>${e(plan.target)} • UI plan</title>
 <style>body{font:16px/1.45 system-ui;margin:24px auto;padding:0 28px;max-width:1440px;color:#182c3a;background:#f0f4f8}h1{font-size:2.3rem;margin:0 0 .25em}h2{margin:1.5em 0 .65em}h3,p{margin:.4em 0}small{color:#00746f;font-weight:700;text-transform:uppercase;letter-spacing:.08em}section{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,300px),1fr));gap:1rem}article,.wiring-panel{background:white;border-radius:.75em;padding:1.15em;overflow-wrap:anywhere;border:1px solid #d4dfe6}code{font-size:.8rem;color:#425763}aside{background:#fef3c7;color:#92400e;border:1px solid #f59e0b;padding:1rem;border-radius:.6rem;overflow-wrap:anywhere;margin:.5rem 0}.review-row{display:flex;flex-wrap:wrap;gap:.5rem 1.25rem;background:#e4eef4;padding:.75rem 1rem;border-radius:.6rem;margin:1rem 0;font-size:.9rem}.wiring-group ul{margin:.4rem 0 0;padding-left:1.2rem}.wiring-group li{margin:.35rem 0}mark{background:#fef3c7;color:#92400e;border:1px solid #f59e0b;padding:.1rem .4rem;border-radius:.3rem;font-size:.8rem}${CALLOUT_CSS}</style>
 <main><small>UI plan · Factory ownership</small><h1>${e(plan.target)}</h1>
 ${reviewRow}
 ${plan.issues.length ? '<aside><strong>Needs review</strong>' + plan.issues.map((i) => '<p>' + e(i) + '</p>').join('') + '</aside>' : ''}
 ${missingFactories(plan)
		.map((f) => '<aside>Missing factory · ' + e(f) + ' · register before assembly</aside>')
		.join('')}
 ${annotatedViewsHtml(plan.views)}
 <h2>Wiring</h2><div class="wiring-panel" data-wiring-panel>${wiringPanelHtml(plan)}</div>
 <h2>Actions and data · ${cards.length}</h2><section>${cards.join('')}</section>
 <h2>UI states</h2><section data-ui-states>${statesHtml}</section></main></html>`;
}

export async function renderWiringSheetPng(
	root: string,
	plan: z.infer<typeof wiring>,
	outPath: string,
	width = 1440
): Promise<void> {
	await shootSheetPng(root, wiringSheet(plan), width, outPath);
}

export function planDocument(plan: z.infer<typeof wiring>, input: Record<string, unknown>) {
	const designSections = input['plan-sections output'];
	const selectedShared =
		input['plan-shared output'] ?? input['plan-shared output: shared components'];
	const { target: name, kind = 'page', model } = plan;
	const entries = componentMappings(plan).map(({ component: path, fields, actions }) => {
		const componentName = path
			.split('/')
			.at(-1)!
			.replace(/\.svelte$/, '');
		const content = [
			componentName,
			input.designRequirements,
			JSON.stringify(designSections),
			JSON.stringify(selectedShared),
			...fields,
			...actions
		]
			.filter(Boolean)
			.join('\n');
		return { componentName, path, content };
	});
	const primary = entries.find((row) => row.componentName === name) ?? entries[0];
	const shared = entries
		.filter((row) => row !== primary)
		.map((row) => ({ ...row, name: row.componentName }));
	const sections = primary
		? [{ ...primary, id: primary.componentName, sharedDependencies: shared.map((row) => row.name) }]
		: [];
	const data = {
		schemaVersion: 1,
		name,
		kind,
		model,
		parts: entries.map((row) => row.componentName),
		sections,
		shared,
		designSections,
		selectedShared,
		uiWiring: plan
	};
	return JSON.stringify(data, null, 2) + '\n';
}
async function writePlanFiles(
	cfg: FactoryRunConfig,
	files: ReturnType<typeof runArtifacts>,
	plan: z.infer<typeof wiring>,
	input: Record<string, unknown>
): Promise<string | undefined> {
	files.write('plan.json', planDocument(plan, input));
	if (!plan.views?.length) return undefined;
	const sheetPng = join(cfg.outDir, 'ui-wiring.png');
	await renderWiringSheetPng(cfg.root, plan, sheetPng);
	return sheetPng;
}

export async function publishWiringArtifacts(
	cfg: FactoryRunConfig,
	ctx: FactoryRunContext,
	plan: z.infer<typeof wiring>,
	build = false
) {
	const files = runArtifacts(cfg.root, cfg.outDir);
	const json = JSON.stringify(plan, null, 2) + '\n';
	const { path } = files.write('ui-wiring.json', json);
	const sheet = files.write('ui-wiring.html', wiringSheet(plan)).path;
	const sheetPng = build ? undefined : await writePlanFiles(cfg, files, plan, ctx.bag);
	const gaps = missingFactories(plan);
	const canAdapt = build && !plan.issues.length && !gaps.length;
	const adapter = canAdapt ? files.write('ui-bindings.mjs', bindingModule(plan)).path : undefined;
	ctx.tally.uiWiring = {
		path,
		sheet,
		...(sheetPng ? { sheetPng } : {}),
		...(plan.model ? { model: plan.model } : {}),
		sha256: digest(json),
		issues: plan.issues,
		...(gaps.length ? { missingFactories: gaps } : {}),
		...(adapter ? { adapter } : {})
	};
}
