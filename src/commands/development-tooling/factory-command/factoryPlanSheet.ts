// @harness-uid u_kw7hf3onif
import { domainFactoryInputs, operationPlans } from './domainFactoryInputs';
import type { FactoryPlanCoverage, FactoryPlannedPart } from './factoryPlan.types';
import type { FactorySharedModule, FactorySharedStatus } from './factoryPlanShared.types';

export const SHEET_CSS = `*{box-sizing:border-box}body{margin:0;background:#f6f5f2;color:#1d1d1f;font:15px/1.35 'Inter',system-ui,sans-serif}
.w{padding:28px 32px 32px;max-width:1440px}h1{font-size:26px;margin:0 0 4px}.sum{font-size:14px;color:#5b5b60;margin:0}
.lbl{font:700 13px system-ui;letter-spacing:.04em;text-transform:uppercase;color:#5b5b60;margin:24px 0 10px}
.line{display:grid;grid-template-columns:repeat(var(--n),minmax(0,180px));gap:12px}
.tile{background:#fff;border:1px solid #deddd8;border-radius:12px;padding:12px;aspect-ratio:1;display:flex;flex-direction:column;gap:6px;overflow:hidden;min-width:0}
.step.ai{border-top:5px solid #6b4fd8}.step.code{border-top:5px solid #2f7d5b}
.top{display:flex;justify-content:space-between;align-items:center}.no{font:700 13px system-ui;color:#5b5b60}.n{font-weight:700;font-size:15px;line-height:1.2;overflow-wrap:normal;word-break:normal}
.chip{align-self:flex-start;font:600 12px system-ui;padding:2px 8px;border-radius:999px;white-space:nowrap}
.chip.ai{background:#ece8fb;color:#4c35b0}.chip.code{background:#e3f1ea;color:#1f5e43}
.job{font-size:13px;line-height:1.3;color:#3a3a3f;display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:3;overflow:hidden;flex-shrink:0}
.groups{display:flex;gap:32px;flex-wrap:wrap;align-items:flex-start}.grp{display:grid;gap:12px;grid-template-columns:repeat(var(--c),172px)}
.gh{grid-column:1/-1;display:flex;gap:8px;align-items:center;font-weight:700}
.g-exists{background:#e3f1ea;color:#1f5e43}.g-move{background:#fdf0d5;color:#8a5a00}.g-new{background:#dbeafe;color:#1e40af}
.sh.exists{border-top:5px solid #2f7d5b}.sh.move{border-top:5px solid #c98a00}.sh.new{border-top:5px solid #2f5fd0}
.uses{margin-top:auto;display:flex;gap:4px;flex-wrap:wrap}.use{font:700 12px system-ui;min-width:22px;text-align:center;padding:2px 6px;border-radius:999px;background:#efeee9;color:#3a3a3f}
.cov{font-size:13px;color:#1f5e43;margin-top:4px}.cov.gap{color:#b42318}
.operation{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,310px),1fr));gap:16px;background:white;border-radius:12px;margin-top:18px;padding:18px;border:1px solid #deddd8;overflow-wrap:anywhere}
.operation strong{display:block;font-size:12px;color:#5b5b60;margin-bottom:4px}
.operation~.line{grid-template-columns:1fr}.operation~.line .tile{aspect-ratio:auto}.operation~.line .job{display:block;overflow-wrap:anywhere}
@media (max-width:760px){.w{padding:20px 16px}.tile{aspect-ratio:auto}.line{grid-template-columns:repeat(2,1fr)}.groups{display:block}.grp{grid-template-columns:repeat(2,1fr);margin-bottom:16px}}`;

export function escapeHtml(text: string): string {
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

/** Let long code names wrap only where a new word starts (camelCase humps). */
function breakName(name: string): string {
	return escapeHtml(name).replace(/([a-z])([A-Z])/g, '$1<wbr>$2');
}

/** First sentence of a responsibility: the tile's one-line job. */
function jobLine(text: string): string {
	return text.split(/(?<=[.;])\s/)[0] ?? text;
}

export function stepTile(part: FactoryPlannedPart, index: number): string {
	const ai = isAiPart(part);
	const chip = ai ? '<span class="chip ai">AI</span>' : '<span class="chip code">Code</span>';
	return `<section class="tile step ${ai ? 'ai' : 'code'}" data-step="${escapeHtml(part.stepId)}">
<div class="top"><span class="no">${index + 1}</span>${chip}</div><span class="n">${breakName(part.name)}</span>
<span class="job">${escapeHtml(jobLine(part.contract.responsibility))}</span></section>`;
}

const GROUPS: Array<[FactorySharedStatus, string]> = [
	['exists', 'Exists'],
	['move', 'Move to shared'],
	['new', 'New']
];

function sharedTile(mod: FactorySharedModule, stepNo: Map<string, number>): string {
	const uses =
		mod.usedBy.length > 0
			? [...mod.usedBy]
					.sort((a, b) => (stepNo.get(a) ?? 99) - (stepNo.get(b) ?? 99))
					.map(
						(step) =>
							`<span class="use" title="${escapeHtml(step)}">${stepNo.get(step) ?? '?'}</span>`
					)
			: ['<span class="use">All</span>'];
	return `<section class="tile sh ${mod.status}" data-shared="${escapeHtml(mod.id)}">
<span class="n">${breakName(mod.name)}</span><span class="job">${escapeHtml(jobLine(mod.does))}</span>
<div class="uses">${uses.join('')}</div></section>`;
}

function sharedGroups(shared: FactorySharedModule[], stepNo: Map<string, number>): string {
	return GROUPS.map(([status, label]) => {
		const mods = shared.filter((mod) => mod.status === status);
		if (mods.length === 0) return '';
		const head = `<div class="gh"><span class="chip g-${status}">${label}</span>${mods.length}</div>`;
		return `<div class="grp" data-group="${status}" style="--c:${Math.min(mods.length, 3)}">${head}${mods.map((mod) => sharedTile(mod, stepNo)).join('')}</div>`;
	}).join('');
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

function operationCard(name: string, parts: FactoryPlannedPart[]) {
	if (parts.length !== 1) return '';
	const input = domainFactoryInputs
		.flatMap((d) => operationPlans(d.domain))
		.find((p) => p.factory === name && p.steps[0].id === parts[0].stepId);
	if (!input) return '';
	const step = input.steps[0];
	const rows = [
		[step.proposal ? 'Proposed API request' : 'API request', step.apiRequest],
		...(step.proposal
			? [
					['Storage', step.proposal.storage],
					['Before launch', step.proposal.prerequisite]
				]
			: []),
		['Proposed shared module', input.domain + 'Data'],
		['Inputs', step.inputs.join(', ')],
		['Outputs', step.outputs.join(', ')],
		['Server', step.server],
		['Client', step.client],
		['Used by', input.consumers.map((path) => path.split('/').pop()).join(', ')]
	];
	return (
		'<section class="operation">' +
		rows
			.map(([label, value]) => '<div><strong>' + label + '</strong>' + escapeHtml(value) + '</div>')
			.join('') +
		'</section>'
	);
}

/** Build the plan review sheet: the factory line as square tiles, then shared module tiles grouped by status. Details stay in plan.json. */
export function buildPlanSheetHtml(
	factoryName: string,
	parts: FactoryPlannedPart[],
	extra: { coverage?: FactoryPlanCoverage; sharedModules?: FactorySharedModule[] } = {}
): string {
	const shared = extra.sharedModules ?? [];
	const ordered = orderPartsForBuild(parts);
	const stepNo = new Map(ordered.map((part, index) => [part.stepId, index + 1]));
	const aiCount = ordered.filter(isAiPart).length;
	const summary = `${ordered.length} factory modules (${aiCount} AI, ${ordered.length - aiCount} code); ${sharedSummary(shared)}. Numbers on shared tiles are the steps that use them.`;
	return `<!doctype html>
<html lang="en">
<head><meta charset="utf-8"/><meta name="viewport" content="width=device-width,initial-scale=1"/>
<title>Plan: ${escapeHtml(factoryName)}</title><style>${SHEET_CSS}</style></head>
<body><div class="w"><h1>Plan: ${escapeHtml(factoryName)}</h1><p class="sum">${escapeHtml(summary)}</p>${coverageLine(extra.coverage)}
${operationCard(factoryName, ordered)}
<div class="lbl">Factory line</div>
<div class="line" data-area="line" style="--n:${Math.min(Math.max(ordered.length, 1), 9)}">${ordered.map(stepTile).join('\n')}</div>
<div class="lbl">Shared modules</div>
<div class="groups" data-area="shared">${sharedGroups(shared, stepNo) || '<span class="job">none</span>'}</div></div></body></html>`;
}
