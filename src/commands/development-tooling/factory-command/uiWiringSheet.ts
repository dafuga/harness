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
import {
	RESPONSIBILITIES_CSS,
	responsibilitiesHtml,
	responsibilitiesText
} from './uiWiringSheetSections';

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
	else if (plan.responsibilities?.approvals.length) status = 'Pending approvals';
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
		...responsibilitiesText(plan.responsibilities, plan.kind ?? 'page'),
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
	const reviewRow = `<div class="review-row" data-wiring-review><span><strong>Review</strong> · ${e(summary.status)}</span><span>Kind: ${e(summary.kind)}</span><span data-plan-model>Model: ${e(summary.model)}${plan.mock ? ' (mock)' : ''}</span><span>Components: ${summary.components}</span><span>Bindings: ${summary.bindings}</span><span>Missing factories: ${summary.missing}</span></div>`;
	const cards = plan.bindings.map(
		(
			b
		) => `<article><small>${e(b.kind)}</small><h3>${e(b.label)}</h3><code>${e(b.component)} · ${e(b.prop)} · ${e(b.selector)}</code>
 <p>${e(b.factory)} → ${e(b.step)} → ${e(b.port)}</p><code>${e(b.module)}</code></article>`
	);
	const statesHtml = statesSectionHtml(plan.states, plan.stateThumbnails);
	return `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; img-src data:"><title>${e(plan.target)} • UI plan</title>
 <style>body{font:16px/1.45 system-ui;margin:24px auto;padding:0 28px;max-width:1440px;color:#182c3a;background:#f0f4f8}h1{font-size:2.3rem;margin:0 0 .25em}h2{margin:1.5em 0 .65em}h3,p{margin:.4em 0}small{color:#00746f;font-weight:700;text-transform:uppercase;letter-spacing:.08em}section{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,300px),1fr));gap:1rem}article,.wiring-panel{background:white;border-radius:.75em;padding:1.15em;overflow-wrap:anywhere;border:1px solid #d4dfe6}code{font-size:.8rem;color:#425763}aside{background:#fef3c7;color:#92400e;border:1px solid #f59e0b;padding:1rem;border-radius:.6rem;overflow-wrap:anywhere;margin:.5rem 0}.review-row{display:flex;flex-wrap:wrap;gap:.5rem 1.25rem;background:#e4eef4;padding:.75rem 1rem;border-radius:.6rem;margin:1rem 0;font-size:.9rem}.wiring-group ul{margin:.4rem 0 0;padding-left:1.2rem}.wiring-group li{margin:.35rem 0}mark{background:#fef3c7;color:#92400e;border:1px solid #f59e0b;padding:.1rem .4rem;border-radius:.3rem;font-size:.8rem}${CALLOUT_CSS}${RESPONSIBILITIES_CSS}</style>
 <main><small>UI plan · Factory ownership</small><h1>${e(plan.target)}</h1>
 ${reviewRow}
 ${plan.issues.length ? '<aside><strong>Needs review</strong>' + plan.issues.map((i) => '<p>' + e(i) + '</p>').join('') + '</aside>' : ''}
 ${missingFactories(plan)
		.map((f) => '<aside>Missing factory · ' + e(f) + ' · register before assembly</aside>')
		.join('')}
 ${responsibilitiesHtml(plan.responsibilities, plan.kind ?? 'page')}
 ${annotatedViewsHtml(plan.views, plan.responsibilities)}
 <h2>Wiring</h2><div class="wiring-panel" data-wiring-panel>${wiringPanelHtml(plan)}</div>
 <h2>Actions and data · ${cards.length}</h2><section>${cards.join('')}</section>
 <h2>UI states</h2><section data-ui-states>${statesHtml}</section></main></html>`;
}

export function wiringScreenshotSheet(plan: z.infer<typeof wiring>) {
	const e = escape;
	const summary = reviewSummary(plan);
	const reviewRow = `<div class="review-row" data-wiring-review><span><strong>Review</strong> · ${e(summary.status)}</span><span>Kind: ${e(summary.kind)}</span><span data-plan-model>Model: ${e(summary.model)}${plan.mock ? ' (mock)' : ''}</span></div>`;
	return `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; img-src data:"><title>${e(plan.target)} • UI plan</title>
 <style>body{font:16px/1.45 system-ui;margin:24px auto;padding:0 28px;max-width:1440px;color:#182c3a;background:#f0f4f8}h1{font-size:2.1rem;margin:0 0 .25em}h2{margin:1.25em 0 .6em}small{color:#00746f;font-weight:700;text-transform:uppercase;letter-spacing:.08em}.review-row{display:flex;flex-wrap:wrap;gap:.5rem 1.25rem;background:#e4eef4;padding:.65rem 1rem;border-radius:.6rem;margin:.75rem 0;font-size:.9rem}${CALLOUT_CSS}</style>
 <main><small>UI plan · Factories used</small><h1>${e(plan.target)}</h1>
 ${reviewRow}
 ${annotatedViewsHtml(plan.views, plan.responsibilities)}</main></html>`;
}

export async function renderWiringSheetPng(
	root: string,
	plan: z.infer<typeof wiring>,
	outPath: string,
	width = 1440
): Promise<void> {
	await shootSheetPng(root, wiringScreenshotSheet(plan), width, outPath);
}

async function writePlanFiles(
	cfg: FactoryRunConfig,
	files: ReturnType<typeof runArtifacts>,
	plan: z.infer<typeof wiring>
): Promise<string | undefined> {
	const planJson =
		JSON.stringify(
			{ name: plan.target, kind: plan.kind ?? 'page', model: plan.model, uiWiring: plan },
			null,
			2
		) + '\n';
	files.write('plan.json', planJson);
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
	const sheetPng = build ? undefined : await writePlanFiles(cfg, files, plan);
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
