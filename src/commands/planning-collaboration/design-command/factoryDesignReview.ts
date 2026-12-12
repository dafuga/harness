// @harness-uid u_mivrfzcqpq
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve, relative } from 'node:path';
import type { FactorySpec } from '../../../../packages/factory-runtime/src';
import type { AskNotifier } from '../../../services/planning-collaboration/factory-review-service/commitAndAsk.types';
import {
	createFakeAskNotifier,
	commitAndAsk
} from '../../../services/planning-collaboration/factory-review-service/commitAndAsk';
import { validateFactoryName } from './factoryDesignBrief';
import { renderFactoryDesignDiagrams } from './factoryDesignDiagrams';
import { renderFactoryReviewSheet } from './factoryDesignSheet';
import {
	checkApproval,
	recordApproval
} from '../../../services/planning-collaboration/factory-review-service/recordApproval';
import type { ApprovalTarget } from '../../../services/planning-collaboration/factory-review-service/recordApproval.types';

import type { FactoryDesignReceipt, FactoryDesignOptions } from './factoryDesign.types';
import type { FactoryRunReceipt } from '../../development-tooling/factory-command/factoryRun.types';
import { resolvePlanModelLadder } from '../../development-tooling/factory-command/factoryPlanContracts';
import { ExpectedCliError } from '../../../core/errors';
import { checkFactoryDesign } from './factoryDesignCheck';

function gitBlobHash(bytes: Buffer): string {
	return createHash('sha1').update(`blob ${bytes.byteLength}\0`).update(bytes).digest('hex');
}

function factoryDir(name: string): string {
	return `designs/factories/${name}`;
}

function approvalTarget(name: string, root: string): ApprovalTarget {
	return {
		root: resolve(root),
		path: `${factoryDir(name)}/factory.json`,
		approvalPath: `${factoryDir(name)}/approved.json`
	};
}

/** Steps 5-6: write factory.json, draw sheet.png beside it, commit both and ask Chief of Staff. */
export async function emitAndAskFactoryDesign(
	name: string,
	root: string,
	spec: FactorySpec,
	options: { outDir?: string; skipPngRender?: boolean; item?: string; notifier: AskNotifier }
) {
	const factoryPath = `${factoryDir(name)}/factory.json`;
	const sheetPath = `${factoryDir(name)}/sheet.png`;
	mkdirSync(join(root, factoryDir(name)), { recursive: true });
	const serialized = `${JSON.stringify(spec, null, '\t')}\n`;
	writeFileSync(join(root, factoryPath), serialized);
	const blob = gitBlobHash(Buffer.from(serialized, 'utf8'));
	const rendered = await renderFactoryReviewSheet({
		root,
		outDir: resolve(root, options.outDir ?? join('output', 'designs', 'factories', name)),
		sheetPath: join(root, sheetPath),
		spec,
		diagrams: renderFactoryDesignDiagrams(spec),
		skipPngRender: options.skipPngRender
	});
	const ask = await commitAndAsk({
		root,
		files: rendered.sheet.path ? [factoryPath, sheetPath] : [factoryPath],
		message: `chore: design factory ${name} for review`,
		question: `Design factory ${name} is ready: ${factoryPath} and sheet.png. Approve with \`harness design factory ${name} --approve <commit>\`.`,
		item: options.item,
		notifier: options.notifier
	});
	return { factoryPath, blob, rendered, ask };
}

/** Step 7: record Daniel's approval of factory.json at a commit in approved.json. */
export async function approveFactoryDesign(
	name: string,
	options: { root: string; commit: string }
) {
	validateFactoryName(name);
	return recordApproval(approvalTarget(name, options.root), options.commit);
}

/** Whether approved.json still matches factory.json (stale after any edit). */
export function checkFactoryDesignApproval(name: string, root: string) {
	validateFactoryName(name);
	return checkApproval(approvalTarget(name, root));
}
export async function buildDesignReceipt(
	name: string,
	ctx: {
		mock: boolean;
		targetRoot: string;
		designDir: string;
		item: string;
		env: Record<string, string | undefined>;
	},
	options: FactoryDesignOptions,
	result: { receipt: FactoryRunReceipt; spec?: FactorySpec; commit?: string }
): Promise<FactoryDesignReceipt> {
	const { receipt, spec, commit } = result;
	if (spec?.name !== name)
		throw new ExpectedCliError('DesignFactory did not produce the requested factory.');
	const checked = checkFactoryDesign(spec, { examples: options.examples });
	if (!checked.valid)
		throw new ExpectedCliError(checked.issues.map((issue) => issue.message).join('; '));
	const { model, effort } = resolvePlanModelLadder({ ...options, env: ctx.env })[0];
	const common = {
		name,
		model,
		effort,
		costUsd: receipt.costUsd,
		paidCalls: receipt.paidCalls,
		modelCalls: designCalls(receipt, !ctx.mock && !options.modelCaller),
		selfFixRounds: 0,
		selfCheck: checked
	};
	if (ctx.mock) {
		const out = await emitAndAskFactoryDesign(name, ctx.targetRoot, spec, {
			outDir: options.outDir,
			skipPngRender: options.skipPngRender,
			item: ctx.item,
			notifier: createFakeAskNotifier()
		});
		return {
			...common,
			mode: 'MOCK',
			factoryPath: out.factoryPath,
			blob: out.blob,
			ask: out.ask,
			diagramPaths: out.rendered.diagramPaths,
			sheetHtmlPath: relative(ctx.targetRoot, out.rendered.sheetHtmlPath),
			sheetPngPaths: out.rendered.sheetPngPaths,
			sheet: out.rendered.sheet
		};
	}
	return { ...common, mode: 'LIVE', ...liveReviewFiles(ctx, commit, options, name) };
}

function liveReviewFiles(
	ctx: { targetRoot: string; designDir: string; item: string },
	commit: string | undefined,
	options: FactoryDesignOptions,
	name: string
) {
	const factoryAbs = join(ctx.designDir, 'factory.json');
	const sheetAbs = join(ctx.designDir, 'sheet.png');
	if (!existsSync(factoryAbs) || !existsSync(sheetAbs) || !commit)
		throw new ExpectedCliError('DesignFactory did not save both review files and a commit.');
	const factoryPath = relative(ctx.targetRoot, factoryAbs);
	const sheet = relative(ctx.targetRoot, sheetAbs);
	return {
		factoryPath,
		blob: createHash('sha256').update(readFileSync(factoryAbs)).digest('hex'),
		diagramPaths: { line: '', states: '', flows: '', data: '' },
		sheetHtmlPath: '',
		sheetPngPaths: { desktop: sheet, phone: sheet },
		sheet: { path: sheet, width: 390, scrollWidth: 390 },
		ask: {
			item: ctx.item,
			commit,
			files: [factoryPath, sheet],
			notifier: 'tracker' as const,
			text: 'DesignFactory completed for ' + name,
			sent: options.notifier?.sent ?? []
		}
	};
}

function designCalls(receipt: FactoryRunReceipt, paid: boolean) {
	return receipt.steps.flatMap((step) =>
		(step.rungHistory ?? []).map((rung) => ({
			role: step.stepId === 'draw-factory' ? ('draw' as const) : ('self-fix' as const),
			model: rung.model,
			effort: rung.effort,
			costUsd: rung.costUsd,
			paid
		}))
	);
}
