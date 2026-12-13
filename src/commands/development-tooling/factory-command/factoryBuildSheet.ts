// @harness-uid u_kw7hf3onif
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { FactoryBuildSheetPaths, FactoryBuildSheetRun } from './factoryBuildSheet.types';
import type { FactoryPlannedPart } from './factoryPlan.types';
import { escapeHtml, orderPartsForBuild, SHEET_CSS, stepTile } from './factoryPlanSheet';
import { shootSheetPng } from './factoryPlanTable';

const BUILD_CSS = `.pair{display:grid;grid-template-columns:repeat(var(--n),minmax(0,180px));grid-template-rows:auto auto;grid-auto-flow:column;gap:12px}
.built{border-top:5px solid #9a9aa0}.built.passed{border-top-color:#2f7d5b}.built.failed{border-top-color:#b42318}
.chip.passed{background:#e3f1ea;color:#1f5e43}.chip.failed{background:#fde4e1;color:#b42318}.chip.none{background:#efeee9;color:#5b5b60}
.fig{font-size:14px;color:#3a3a3f}.fig b{font-size:18px;color:#1d1d1f}.muted{color:#5b5b60}
@media (max-width:760px){.pair{grid-template-columns:repeat(2,1fr);grid-auto-flow:row}}`;

const CHIP = { passed: 'Passed', failed: 'Failed', none: 'Not built' } as const;

function money(usd: number): string {
	return `$${usd.toFixed(2)}`;
}

function builtTile(part: FactoryPlannedPart, index: number, run: FactoryBuildSheetRun): string {
	const step = run.steps.find((s) => s.stepId === part.stepId);
	const state = step?.status ?? 'none';
	const head = `<div class="top"><span class="no">${index + 1}</span><span class="chip ${state}">${CHIP[state]}</span></div>`;
	if (!step) {
		return `<section class="tile built none" data-built="${escapeHtml(part.stepId)}">${head}<span class="muted">Not built in this run</span></section>`;
	}
	const passed = step.verdicts.filter((verdict) => verdict.passed).length;
	const failedLane = step.failedLane
		? `<span class="fig">Failed lane: ${escapeHtml(step.failedLane)}</span>`
		: '';
	return `<section class="tile built ${state}" data-built="${escapeHtml(part.stepId)}">${head}
<span class="fig"><b>${passed}/${part.judgeRows.length}</b> test rows</span>
<span class="fig">${step.attempts} attempt${step.attempts === 1 ? '' : 's'} · ${step.costUsd === 0 ? '' : money(step.costUsd)}</span>${failedLane}</section>`;
}

function costSummary(run: FactoryBuildSheetRun) {
	const models = run.modelCalls?.map((call) => call.model) ?? [run.model];
	const subscription =
		models.length > 0 &&
		models.every((model) => model === 'gemini-4-hydrogen' || model === 'muse-ember-1.1');
	if (run.mode === 'LIVE' && run.costUsd === 0 && subscription) {
		const n = run.modelCalls?.length ?? run.paidCalls;
		return (
			n +
			' subscription call' +
			(n === 1 ? '' : 's') +
			' · ' +
			[...new Set(models)].join(', ') +
			' · no per-call charge reported'
		);
	}
	return money(run.costUsd) + ' · ' + run.paidCalls + ' paid calls';
}

/** Build sheet: each plan tile (top) with the part built from it (below): pass/fail, rows, attempts, cost. */
export function buildFactoryBuildSheetHtml(
	factoryName: string,
	parts: FactoryPlannedPart[],
	run: FactoryBuildSheetRun
): string {
	const ordered = orderPartsForBuild(parts);
	const passed = run.steps.filter((step) => step.status === 'passed').length;
	const summary = `${run.mode} · ${run.status} · ${passed}/${ordered.length} parts passed · ${costSummary(run)}`;
	const cells = ordered
		.map((part, index) => `${stepTile(part, index)}\n${builtTile(part, index, run)}`)
		.join('\n');
	return `<!doctype html>
<html lang="en">
<head><meta charset="utf-8"/><meta name="viewport" content="width=device-width,initial-scale=1"/>
<title>Build: ${escapeHtml(factoryName)}</title><style>${SHEET_CSS}\n${BUILD_CSS}</style></head>
<body><div class="w"><h1>Build: ${escapeHtml(factoryName)}</h1><p class="sum">${escapeHtml(summary)}</p>
<div class="lbl">Plan tile, then the part built from it</div>
<div class="pair" data-area="build" style="--n:${Math.min(Math.max(ordered.length, 1), 9)}">${cells}</div></div></body></html>`;
}

/** Write build-sheet.html and, when asked, its desktop (1440px) and phone (390px) pictures. */
export async function renderFactoryBuildSheet(options: {
	root: string;
	outDir: string;
	factoryName: string;
	parts: FactoryPlannedPart[];
	run: FactoryBuildSheetRun;
	png: boolean;
}): Promise<FactoryBuildSheetPaths> {
	mkdirSync(options.outDir, { recursive: true });
	const html = buildFactoryBuildSheetHtml(options.factoryName, options.parts, options.run);
	const htmlPath = join(options.outDir, 'build-sheet.html');
	writeFileSync(htmlPath, html);
	if (!options.png) return { htmlPath, desktopPng: null, phonePng: null };
	const desktopPng = join(options.outDir, 'build-sheet.png');
	const phonePng = join(options.outDir, 'build-sheet.phone.png');
	await shootSheetPng(options.root, html, 1440, desktopPng);
	await shootSheetPng(options.root, html, 390, phonePng);
	return { htmlPath, desktopPng, phonePng };
}
