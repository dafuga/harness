// @harness-uid u_kw7hf3onif
import { mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import type { ArtboardSize } from '../../../../packages/reports/src/utils/planning-collaboration/designCanvas.types';
import { factoryAiModelLadder } from '../../../configs/agents-providers/factoryAiModelConfig';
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
import type { FactorySharedModule } from './factoryPlanShared.types';
import { buildPlanSheetHtml } from './factoryPlanSheet';

const MARK_ORDER: Record<FactoryReuseMark, number> = {
	'new-shared': 0,
	'reuse-existing': 1,
	'reuse-planned': 2,
	'factory-specific': 3
};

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

/** Render offline at 1x. Only fixed artboards supply a height. Sheets include all overflow. */
export async function shootSheetPng(
	root: string,
	html: string,
	size: number | ArtboardSize,
	path: string,
	rendered?: { tag: string; id: string; className: string }[]
): Promise<void> {
	const browser = await (await loadChromium(root)).launch();
	try {
		const context = await browser.newContext({
			viewport: typeof size === 'number' ? { width: size, height: 844 } : size,
			deviceScaleFactor: 1,
			javaScriptEnabled: false
		});
		try {
			await context.route('**/*', (route) => route.abort());
			const page = await context.newPage();
			await page.setContent(html, { waitUntil: 'load' });
			await page.screenshot({ path, fullPage: typeof size === 'number', animations: 'disabled' });
			if (rendered) {
				const elements = await page.evaluate(() =>
					Array.from(document.body.querySelectorAll('*'))
						.filter((el) => el.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true }))
						.map((el) => ({
							tag: el.localName,
							id: el.id,
							className: el.getAttribute('class') ?? ''
						}))
				);
				for (const element of elements) rendered.push(element);
			}
		} finally {
			await context.close();
		}
	} finally {
		await browser.close();
	}
}

/** Write the plan review sheet HTML and render its desktop (1440px) and phone (390px) pictures offline. */
export async function renderPlanReviewTable(options: {
	root: string;
	outDir: string;
	factoryName: string;
	parts: FactoryPlannedPart[];
	coverage?: FactoryPlanCoverage;
	sharedModules?: FactorySharedModule[];
	skipPngRender?: boolean;
}): Promise<{ tableHtmlPath: string; tablePngPath: string | null; phonePngPath: string | null }> {
	mkdirSync(options.outDir, { recursive: true });
	const html = buildPlanSheetHtml(options.factoryName, options.parts, {
		coverage: options.coverage,
		sharedModules: options.sharedModules ?? []
	});
	const tableHtmlPath = join(options.outDir, 'plan-table.html');
	writeFileSync(tableHtmlPath, html);
	if (options.skipPngRender) return { tableHtmlPath, tablePngPath: null, phonePngPath: null };

	const tablePngPath = join(options.outDir, 'plan-table.png');
	const phonePngPath = join(options.outDir, 'plan-table.phone.png');
	await shootSheetPng(options.root, html, 1440, tablePngPath);
	await shootSheetPng(options.root, html, 390, phonePngPath);
	return { tableHtmlPath, tablePngPath, phonePngPath };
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
		coverage,
		sharedModules: ctx.sharedModules,
		skipPngRender: options.skipPngRender
	});
	const mode = ctx.mock ? ('MOCK' as const) : ('LIVE' as const);
	const question = `Review the plan (${planApprovalVersion(approvalHash)})?`;
	const planPath = join(outDir, 'plan.json');
	const firstRung = ctx.modelLadder[0] ?? factoryAiModelLadder[0];
	const receipt: FactoryPlanReceipt = {
		mode,
		name: ctx.name,
		model: firstRung.model,
		effort: firstRung.effort,
		modelLadder: ctx.modelLadder,
		designPath: ctx.designPath,
		costUsd: ctx.mock ? 0 : ctx.costUsd,
		parts,
		sharedModules: ctx.sharedModules,
		coverage,
		approvalHash,
		judgeContentHash: computeJudgeContentHash(parts),
		approvalDiff: null,
		tableMarkdown,
		planPath,
		tableHtmlPath: rendered.tableHtmlPath,
		tablePngPath: rendered.tablePngPath,
		phonePngPath: rendered.phonePngPath,
		review: { question, approvalHash, mode },
		modelCalls: ctx.modelCalls,
		paidCalls: ctx.modelCalls.filter((call) => call.paid).length
	};
	if (options.previousPlan)
		receipt.approvalDiff = compareFactoryPlanApproval(options.previousPlan, receipt);
	writeFileSync(planPath, `${JSON.stringify(receipt, null, '\t')}\n`);
	return receipt;
}
