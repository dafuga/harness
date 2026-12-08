// @harness-uid u_kw7hf3onif
import { mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { factoryAiModelConfig } from '../../../configs/agents-providers/factoryAiModelConfig';
import { loadChromium } from '../../../services/planning-collaboration/design-canvas-service/loadChromium';
import type {
	FactoryPlanCoverage,
	FactoryPlanEmitContext,
	FactoryPlanOptions,
	FactoryPlanReceipt,
	FactoryPlannedPart,
	FactoryReuseMark
} from './factoryPlan.types';
import {
	compareFactoryPlanApproval,
	computeApprovalHash,
	computeJudgeContentHash,
	planApprovalVersion
} from './factoryPlanCoverage';

const MARK_ORDER: Record<FactoryReuseMark, number> = {
	'new-shared': 0,
	'reuse-existing': 1,
	'reuse-planned': 2,
	'factory-specific': 3
};

function escapeHtml(text: string): string {
	return text
		.replace(/&/g, '&amp;')
		.replace(/</g, '&lt;')
		.replace(/>/g, '&gt;')
		.replace(/"/g, '&quot;');
}

/** Order parts so shared and new-shared parts appear before factory-specific parts. */
export function sortPartsForReview(parts: FactoryPlannedPart[]): FactoryPlannedPart[] {
	return [...parts].sort((a, b) => {
		const diff = MARK_ORDER[a.reuseMark] - MARK_ORDER[b.reuseMark];
		return diff !== 0 ? diff : a.name.localeCompare(b.name);
	});
}

/** Format the review table with one row per step/part. */
export function formatPlanReviewTable(parts: FactoryPlannedPart[]): string {
	const header =
		'| Name | Kind | Mark | Contract summary | Depends on | Design rows covered | Proof |';
	const sep = '| --- | --- | --- | --- | --- | --- | --- |';
	const rows = parts.map((part) =>
		[
			part.name,
			part.unitKind,
			part.reuseMark,
			part.contract.responsibility,
			part.dependsOn.join(', ') || '—',
			part.designRowsCovered.join(', '),
			part.proof
		]
			.map((cell) => cell.replace(/\|/g, '\\|'))
			.join(' | ')
	);
	return [header, sep, ...rows.map((row) => `| ${row} |`)].join('\n');
}

function buildPlanTableHtml(factoryName: string, parts: FactoryPlannedPart[]): string {
	const body = parts
		.map(
			(part) => `<tr>
<td><strong>${escapeHtml(part.name)}</strong><div class="sub">${escapeHtml(part.unitId)}</div></td>
<td>${escapeHtml(part.unitKind)}</td>
<td><span class="pill pill-${escapeHtml(part.reuseMark)}">${escapeHtml(part.reuseMark)}</span></td>
<td>${escapeHtml(part.contract.responsibility)}</td>
<td>${escapeHtml(part.dependsOn.join(', ') || '—')}</td>
<td>${escapeHtml(part.designRowsCovered.join(', '))}</td>
<td>${escapeHtml(part.proof)}</td>
</tr>`
		)
		.join('\n');
	return `<!doctype html>
<html lang="en">
<head><meta charset="utf-8"/><title>${escapeHtml(factoryName)} — Factory Plan Review</title>
<style>
body{margin:0;padding:24px;background:#f8fafc;color:#0f172a;font:13px/1.45 -apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif}
.card{max-width:1220px;margin:0 auto;background:#fff;border:1px solid #e2e8f0;border-radius:12px;padding:18px}
h1{margin:0 0 12px;font-size:20px}
table{width:100%;border-collapse:collapse}
th,td{text-align:left;padding:8px 10px;border-bottom:1px solid #e2e8f0;vertical-align:top}
th{color:#475569;font-size:12px;font-weight:600}
td{overflow-wrap:anywhere}
@media (max-width:640px){body{padding:12px}.card{padding:12px}thead{display:none}table,tbody,tr,td{display:block;width:auto}tr{padding:8px 0;border-bottom:1px solid #e2e8f0}td{border:0;padding:2px 0}}
.sub{color:#64748b;font-size:11px;font-family:ui-monospace,monospace}
.pill{display:inline-block;padding:2px 8px;border-radius:999px;font-size:11px;font-weight:600;background:#eef2ff;color:#3730a3}
.pill-factory-specific{background:#f1f5f9;color:#334155}
.pill-reuse-existing{background:#dcfce7;color:#166534}
</style></head>
<body><div class="card"><h1>${escapeHtml(factoryName)} — Factory Plan Review Table</h1>
<table><thead><tr><th>Name</th><th>Kind</th><th>Mark</th><th>Contract summary</th><th>Depends on</th><th>Design rows covered</th><th>Proof</th></tr></thead>
<tbody>${body}</tbody></table></div></body></html>`;
}

/** Write the plan review table HTML and render its PNG picture offline. */
export async function renderPlanReviewTable(options: {
	root: string;
	outDir: string;
	factoryName: string;
	parts: FactoryPlannedPart[];
	skipPngRender?: boolean;
}): Promise<{ tableHtmlPath: string; tablePngPath: string | null }> {
	mkdirSync(options.outDir, { recursive: true });
	const html = buildPlanTableHtml(options.factoryName, options.parts);
	const tableHtmlPath = join(options.outDir, 'plan-table.html');
	writeFileSync(tableHtmlPath, html);
	if (options.skipPngRender) return { tableHtmlPath, tablePngPath: null };

	const tablePngPath = join(options.outDir, 'plan-table.png');
	const browser = await (await loadChromium(options.root)).launch();
	try {
		const context = await browser.newContext({
			viewport: { width: 1280, height: 800 },
			deviceScaleFactor: 1,
			javaScriptEnabled: false
		});
		try {
			await context.route('**/*', (route) => route.abort());
			const page = await context.newPage();
			await page.setContent(html, { waitUntil: 'load' });
			await page.screenshot({ path: tablePngPath, fullPage: true });
		} finally {
			await context.close();
		}
	} finally {
		await browser.close();
	}
	return { tableHtmlPath, tablePngPath };
}

/** Write plan.json and render the review table picture (step 6 commits and asks after). */
export async function emitFactoryPlan(
	ctx: FactoryPlanEmitContext,
	parts: FactoryPlannedPart[],
	coverage: FactoryPlanCoverage,
	options: FactoryPlanOptions
): Promise<FactoryPlanReceipt> {
	const approvalHash = computeApprovalHash(parts);
	const tableMarkdown = formatPlanReviewTable(parts);
	const outDir = resolve(
		ctx.root,
		options.outDir ?? join('output', 'build-plans', 'factories', ctx.name)
	);
	mkdirSync(outDir, { recursive: true });
	const rendered = await renderPlanReviewTable({
		root: ctx.root,
		outDir,
		factoryName: ctx.name,
		parts,
		skipPngRender: options.skipPngRender
	});
	const mode = ctx.mock ? ('MOCK' as const) : ('LIVE' as const);
	const question = `Review the plan (${planApprovalVersion(approvalHash)})?`;
	const planPath = join(outDir, 'plan.json');
	const receipt: FactoryPlanReceipt = {
		mode,
		name: ctx.name,
		model: factoryAiModelConfig.model,
		effort: factoryAiModelConfig.effort,
		designPath: ctx.designPath,
		costUsd: ctx.mock ? 0 : ctx.costUsd,
		parts,
		coverage,
		approvalHash,
		judgeContentHash: computeJudgeContentHash(parts),
		approvalDiff: null,
		tableMarkdown,
		planPath,
		tableHtmlPath: rendered.tableHtmlPath,
		tablePngPath: rendered.tablePngPath,
		review: { question, approvalHash, mode },
		modelCalls: ctx.modelCalls,
		paidCalls: ctx.modelCalls.filter((call) => call.paid).length
	};
	if (options.previousPlan)
		receipt.approvalDiff = compareFactoryPlanApproval(options.previousPlan, receipt);
	writeFileSync(planPath, `${JSON.stringify(receipt, null, '\t')}\n`);
	return receipt;
}
