// @harness-uid u_kw7hf3onif
import { factoryAiModelConfig } from '../../../configs/agents-providers/factoryAiModelConfig';
import type { FactoryPlanCoverage, FactoryPlannedPart } from './factoryPlan.types';
import type { FactorySharedModule, FactorySharedStatus } from './factoryPlanShared.types';

const SHEET_CSS = `*{box-sizing:border-box}body{margin:0;background:#f6f5f2;color:#1d1d1f;font:16px/1.4 'Inter',system-ui,sans-serif}
.w{padding:20px 16px 28px}h1{font-size:24px;margin:0 0 4px}.sum{font-size:14px;color:#5b5b60;margin:0 0 14px}
.part{background:#fff;border:1px solid #deddd8;border-radius:12px;padding:10px 12px;margin:0 0 8px;overflow-wrap:anywhere}
.part.ai{border-left:5px solid #6b4fd8}.part.code{border-left:5px solid #2f7d5b}
.h{display:flex;justify-content:space-between;gap:8px;align-items:baseline}.n{font-weight:700}
.tag{font:600 12px system-ui;padding:2px 8px;border-radius:999px;white-space:nowrap}.tag.ai{background:#ece8fb;color:#4c35b0}.tag.code{background:#e3f1ea;color:#1f5e43}
.st{display:inline-block;font:600 12px system-ui;margin-top:4px;padding:1px 8px;border-radius:999px;background:#dbeafe;color:#1e40af}
.r{font-size:14px;margin-top:4px}.r b{color:#5b5b60;font-weight:600;margin-right:4px}ul{margin:2px 0 0;padding-left:20px}
h2{font-size:18px;margin:18px 0 8px}.shared{background:#fff;border:1px solid #deddd8;border-radius:12px;padding:10px 12px;margin:0 0 8px;overflow-wrap:anywhere}
.s-exists{background:#e3f1ea;color:#1f5e43}.s-move{background:#fdf0d5;color:#8a5a00}.s-new{background:#dbeafe;color:#1e40af}.w2{font:12px ui-monospace,monospace;color:#5b5b60}
.cov{font-size:13px;color:#1f5e43;margin-top:6px}.cov.gap{color:#b42318}.w>.cov{margin:0 0 12px}`;

function escapeHtml(text: string): string {
	return text
		.replace(/&/g, '&amp;')
		.replace(/</g, '&lt;')
		.replace(/>/g, '&gt;')
		.replace(/"/g, '&quot;');
}

/** Order parts so every part comes after the steps it depends on, keeping plan order otherwise. */
export function orderPartsForBuild(parts: FactoryPlannedPart[]): FactoryPlannedPart[] {
	const byStep = new Map(parts.map((part) => [part.stepId, part]));
	const placed = new Set<string>();
	const ordered: FactoryPlannedPart[] = [];
	const visit = (part: FactoryPlannedPart, path: Set<string>) => {
		if (placed.has(part.stepId) || path.has(part.stepId)) return;
		path.add(part.stepId);
		for (const dep of part.dependsOn) {
			const before = byStep.get(dep);
			if (before) visit(before, path);
		}
		placed.add(part.stepId);
		ordered.push(part);
	};
	for (const part of parts) visit(part, new Set());
	return ordered;
}

function isAiPart(part: FactoryPlannedPart): boolean {
	return part.judgeRows.some((row) => row.lane === 'ai-replay');
}

function row(label: string, values: string[]): string {
	const text = values.length > 0 ? values.map(escapeHtml).join(', ') : 'none';
	return `<div class="r"><b>${label}</b>${text}</div>`;
}

/** Keep a card line to one line: the first three values, then how many more. */
function shortList(values: string[]): string[] {
	return values.length > 3 ? [...values.slice(0, 3), `+${values.length - 3} more`] : values;
}

function testsLine(part: FactoryPlannedPart): string {
	const lanes = [...new Set(part.judgeRows.map((test) => test.lane))].join(', ');
	return `<div class="r"><b>Tests</b>${part.judgeRows.length} rows (${escapeHtml(lanes || 'none')})</div>`;
}

function usesFor(part: FactoryPlannedPart, shared: FactorySharedModule[]): string[] {
	return shared.filter((mod) => mod.usedBy.includes(part.stepId)).map((mod) => mod.name);
}

function partCard(part: FactoryPlannedPart, index: number, shared: FactorySharedModule[]): string {
	const ai = isAiPart(part);
	const tag = ai
		? `<span class="tag ai">AI · ${escapeHtml(factoryAiModelConfig.model)} ${escapeHtml(factoryAiModelConfig.effort)}</span>`
		: '<span class="tag code">Plain code</span>';
	return `<section class="part ${ai ? 'ai' : 'code'}" data-step="${escapeHtml(part.stepId)}">
<div class="h"><span class="n">${index + 1}. ${escapeHtml(part.name)}</span>${tag}</div>
<div class="r">${escapeHtml(part.contract.responsibility)}</div>
${row('In', part.contract.inputs)}${row('Out', part.contract.outputs)}
${row('Errors', shortList(part.contract.errors))}${testsLine(part)}${row('Uses', usesFor(part, shared))}
<div class="cov"><b>Covers</b> ${part.designRowsCovered.length} design checks${part.dependsOn.length > 0 ? ` · after ${escapeHtml(part.dependsOn.join(', '))}` : ''}</div>
</section>`;
}

const STATUS_LABEL: Record<FactorySharedStatus, string> = {
	exists: 'Exists',
	move: 'Move to shared',
	new: 'New'
};

function sharedCard(mod: FactorySharedModule): string {
	const used = mod.usedBy.length > 0 ? mod.usedBy.join(', ') : 'whole factory';
	const where = mod.where ? `<div class="r w2">${escapeHtml(mod.where)}</div>` : '';
	return `<section class="shared ${mod.status}" data-shared="${escapeHtml(mod.id)}">
<div class="h"><span class="n">${escapeHtml(mod.name)}</span><span class="tag s-${mod.status}">${STATUS_LABEL[mod.status]}</span></div>
<div class="r">${escapeHtml(mod.does)}</div>${where}
<div class="r"><b>Used by</b>${escapeHtml(used)}</div>
</section>`;
}

function sharedSummary(shared: FactorySharedModule[]): string {
	const count = (status: FactorySharedStatus) =>
		shared.filter((mod) => mod.status === status).length;
	return `${shared.length} shared: ${count('exists')} exist, ${count('move')} to move to shared, ${count('new')} new`;
}

function coverageLine(coverage?: FactoryPlanCoverage): string {
	if (!coverage) return '';
	if (coverage.complete)
		return '<div class="cov">Every design check has at least one test row ✓</div>';
	const gaps = coverage.uncoveredRows.map(escapeHtml).join(', ');
	return `<div class="cov gap">Not covered yet: ${gaps}</div>`;
}

/** Build the plan review sheet: the factory's own modules in build order, then the shared modules it needs. */
export function buildPlanSheetHtml(
	factoryName: string,
	parts: FactoryPlannedPart[],
	extra: { coverage?: FactoryPlanCoverage; sharedModules?: FactorySharedModule[] } = {}
): string {
	const shared = extra.sharedModules ?? [];
	const ordered = orderPartsForBuild(parts);
	const aiCount = ordered.filter(isAiPart).length;
	const summary = `${ordered.length} factory modules (${aiCount} AI, ${ordered.length - aiCount} plain code); ${sharedSummary(shared)}.`;
	const cards = ordered.map((part, index) => partCard(part, index, shared)).join('\n');
	return `<!doctype html>
<html lang="en">
<head><meta charset="utf-8"/><meta name="viewport" content="width=device-width,initial-scale=1"/>
<title>Plan: ${escapeHtml(factoryName)}</title><style>${SHEET_CSS}</style></head>
<body><div class="w"><h1>Plan: ${escapeHtml(factoryName)}</h1><p class="sum">${escapeHtml(summary)}</p>${coverageLine(extra.coverage)}
<h2>Factory modules</h2>
${cards}
<h2>Shared modules</h2>
${shared.map(sharedCard).join('\n') || '<div class="r">none</div>'}</div></body></html>`;
}
