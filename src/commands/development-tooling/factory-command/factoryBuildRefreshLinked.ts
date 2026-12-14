import { createHash } from 'node:crypto';
import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve, sep } from 'node:path';
import { ExpectedCliError } from '../../../core/errors';
import { LINKED_TRACKER_SHAPES, linkedOperationForPart } from './factoryActionShapesCatalog';
import { replayJudgeBuiltFactory, type ReplayJudgeResult } from './factoryBuildReplayJudge';
import { deriveRowActionReplies } from './factoryPlanActionReplies';
import { computeApprovalHash, computeJudgeContentHash } from './factoryPlanCoverage';
import type { FactoryJudgeRow, FactoryPlannedPart, FactoryPlanReceipt } from './factoryPlan.types';

const ALL_BOARD_COLUMNS = ['needs-you', 'blocked', 'progress', 'todo', 'done'] as const;
const SAMPLE_UUID = '00000000-0000-4000-8000-000000000001';

export interface RefreshLinkedOptions {
	root: string;
	fromDir: string;
	outDir: string;
	planPath: string;
	planOutPath?: string;
	designPath?: string;
}

export interface RefreshLinkedResult {
	name: string;
	fromDir: string;
	outDir: string;
	planPath: string;
	planSha256: string;
	requiresApproval: true;
	approvalCommand: string;
	replay: ReplayJudgeResult;
}

function assertDistinctPath(fromPath: string, toPath: string, label: string): void {
	if (toPath === fromPath || toPath.startsWith(fromPath + sep)) {
		throw new ExpectedCliError(`${label} (${toPath}) must be a distinct new path outside ${fromPath}.`);
	}
}

function isFailureRow(row: FactoryJudgeRow): boolean {
	return row.lane === 'failure' || row.scenario === 'failure';
}

function projectRowInput(
	operation: string,
	row: FactoryJudgeRow,
	existingSample?: Record<string, unknown>
): Record<string, unknown> {
	if (isFailureRow(row)) {
		if (/extra/i.test(row.id) || /extra/i.test(row.description)) {
			return operation === 'ReadTaskDetailLinked'
				? { itemId: 'sample-1', unexpected: true }
				: { unexpected: true };
		}
		return operation === 'ReadTaskDetailLinked' ? { itemId: ' bad id ' } : { unexpected: true };
	}
	if (operation === 'ReadTasksBoardLinked') {
		const rawCol = typeof existingSample?.column === 'string' ? existingSample.column : undefined;
		if (!rawCol) return {};
		const offset = typeof existingSample?.offset === 'number' ? existingSample.offset : 0;
		const limit = typeof existingSample?.limit === 'number' ? existingSample.limit : 20;
		return { column: rawCol, offset, limit };
	}
	if (operation === 'ReadTaskDetailLinked') {
		const itemId =
			typeof existingSample?.itemId === 'string' && /^[a-z0-9-]{1,200}$/i.test(existingSample.itemId)
				? existingSample.itemId
				: 'sample-1';
		return { itemId };
	}
	if (operation === 'SubmitAnswerLinked') {
		const id = typeof existingSample?.id === 'string' && existingSample.id.trim() ? existingSample.id : SAMPLE_UUID;
		const out: Record<string, unknown> = {
			id,
			agentId: typeof existingSample?.agentId === 'string' ? existingSample.agentId : 'agent-sample-1',
			itemId: typeof existingSample?.itemId === 'string' ? existingSample.itemId : 'item-sample-1',
			question: typeof existingSample?.question === 'string' ? existingSample.question : 'Proceed with sample release?',
			text: typeof existingSample?.text === 'string' ? existingSample.text : 'Approve'
		};
		if (typeof existingSample?.option === 'number') out.option = existingSample.option;
		if (existingSample?.confirmed === true) out.confirmed = true;
		return out;
	}
	if (operation === 'SendChiefMessageLinked') {
		const id = typeof existingSample?.id === 'string' && existingSample.id.trim() ? existingSample.id : SAMPLE_UUID;
		return {
			id,
			text: typeof existingSample?.text === 'string' ? existingSample.text : 'Sample status check'
		};
	}
	return {};
}

function projectReplyForInput(
	operation: string,
	row: FactoryJudgeRow,
	input: Record<string, unknown>,
	baseReply: Record<string, unknown>
): Record<string, unknown> {
	const reply = structuredClone(baseReply);
	if (operation === 'ReadTasksBoardLinked') {
		const col = typeof input.column === 'string' ? input.column : undefined;
		const offset = typeof input.offset === 'number' ? input.offset : 0;
		reply.columns = col
			? [{ column: col, cards: [], offset, total: 0 }]
			: ALL_BOARD_COLUMNS.map((c) => ({ column: c, cards: [], offset: 0, total: 0 }));
		return reply;
	}
	if (operation === 'ReadTaskDetailLinked') {
		const hint = `${row.id} ${row.description}`;
		if (/unavailable|guard-unreadable/i.test(hint)) return { status: 'unavailable' };
		if (/unknown|hidden/i.test(hint)) {
			return {
				status: 'ready',
				task: null,
				readAt: '2026-01-01T00:00:00.000Z',
				changedAt: '1970-01-01T00:00:00.000Z'
			};
		}
		const itemId = typeof input.itemId === 'string' ? input.itemId : 'sample-1';
		const task = reply.task as { card?: { row?: { key?: string; itemId?: string } } } | undefined;
		if (task?.card?.row) {
			task.card.row.key = itemId;
			task.card.row.itemId = itemId;
		}
		return reply;
	}
	if (operation === 'SubmitAnswerLinked' || operation === 'SendChiefMessageLinked') {
		reply.id = typeof input.id === 'string' ? input.id : SAMPLE_UUID;
		return reply;
	}
	return reply;
}

function buildRefreshedPart(
	part: FactoryPlannedPart,
	outsideActions: string[] | undefined,
	existingSamples: Record<string, Record<string, unknown>>
): { part: FactoryPlannedPart; samples: Record<string, Record<string, unknown>> } {
	const operation = linkedOperationForPart(part);
	if (!operation || !Object.hasOwn(LINKED_TRACKER_SHAPES, operation)) {
		throw new ExpectedCliError(`Part ${part.name} (${part.unitId}) is not a known linked Tracker operation.`);
	}
	const action = LINKED_TRACKER_SHAPES[operation].action;
	const samples: Record<string, Record<string, unknown>> = {};
	const nextRows: FactoryJudgeRow[] = part.judgeRows.map((row) => {
		const input = projectRowInput(operation, row, existingSamples[row.id]);
		if (isFailureRow(row)) {
			samples[row.id] = input;
			const { actionReplies: _drop, ...cleanRow } = row;
			return cleanRow;
		}
		const derived = deriveRowActionReplies(part, row, outsideActions ?? [action]);
		const baseReply = derived?.[action] ?? {};
		const projected = projectReplyForInput(operation, row, input, baseReply);
		samples[row.id] = { ...input, $actions: { [action]: { reply: projected } } };
		return { ...row, actionReplies: { [action]: projected } };
	});
	return { part: { ...part, judgeRows: nextRows }, samples };
}

/**
 * Deterministically re-plan canonical linked actionReplies + samples into a DISTINCT new
 * output folder (zero model calls, preserves original receipts, requires explicit new approval)
 * and immediately replays the real step judge against the copied built/repaired steps.
 */
export async function refreshLinkedBuiltFactory(
	name: string,
	options: RefreshLinkedOptions
): Promise<RefreshLinkedResult> {
	const root = resolve(options.root);
	const fromDir = resolve(root, options.fromDir);
	const outDir = resolve(root, options.outDir);
	const srcPlanPath = resolve(root, options.planPath);
	const outPlanPath = resolve(root, options.planOutPath ?? join(outDir, 'plan.json'));
	const designPath = resolve(root, options.designPath ?? join('designs', 'factories', name, 'factory.json'));
	assertDistinctPath(fromDir, outDir, '--out');
	assertDistinctPath(srcPlanPath, outPlanPath, '--plan-out');
	if (!existsSync(srcPlanPath)) throw new ExpectedCliError(`Source plan not found: ${srcPlanPath}`);
	const plan = JSON.parse(readFileSync(srcPlanPath, 'utf8')) as FactoryPlanReceipt;
	const outsideByStep = new Map<string, string[]>();
	if (existsSync(designPath)) {
		const design = JSON.parse(readFileSync(designPath, 'utf8')) as {
			steps?: Array<{ id: string; outsideActions?: string[] }>;
		};
		for (const s of design.steps ?? []) {
			if (Array.isArray(s.outsideActions)) outsideByStep.set(s.id, s.outsideActions);
		}
	}
	mkdirSync(outDir, { recursive: true });
	const origReceipt = join(fromDir, 'receipt.json');
	if (existsSync(origReceipt)) copyFileSync(origReceipt, join(outDir, 'original-receipt.json'));
	const nextParts: FactoryPlannedPart[] = [];
	for (const part of plan.parts) {
		const srcStepDir = join(fromDir, 'steps', part.stepId);
		const dstStepDir = join(outDir, 'steps', part.stepId);
		const srcCode = join(srcStepDir, `${part.stepId}.ts`);
		if (!existsSync(srcCode)) throw new ExpectedCliError(`Step file not found: ${srcCode}`);
		const existingSamples = existsSync(join(srcStepDir, 'samples.json'))
			? (JSON.parse(readFileSync(join(srcStepDir, 'samples.json'), 'utf8')) as Record<string, Record<string, unknown>>)
			: {};
		const refreshed = buildRefreshedPart(part, outsideByStep.get(part.stepId), existingSamples);
		nextParts.push(refreshed.part);
		mkdirSync(dstStepDir, { recursive: true });
		copyFileSync(srcCode, join(dstStepDir, `${part.stepId}.ts`));
		writeFileSync(join(dstStepDir, 'samples.json'), JSON.stringify(refreshed.samples, null, 2) + '\n');
		writeFileSync(join(dstStepDir, 'judge-rows.json'), JSON.stringify(refreshed.part.judgeRows, null, 2) + '\n');
	}
	const updatedPlan: FactoryPlanReceipt = {
		...plan,
		parts: nextParts,
		approvalHash: computeApprovalHash(nextParts),
		judgeContentHash: computeJudgeContentHash(nextParts)
	};
	const planText = JSON.stringify(updatedPlan, null, 2) + '\n';
	mkdirSync(dirname(outPlanPath), { recursive: true });
	writeFileSync(outPlanPath, planText);
	const planSha256 = createHash('sha256').update(planText).digest('hex');
	const replay = await replayJudgeBuiltFactory(name, {
		root,
		outDir,
		planPath: outPlanPath,
		designPath
	});
	return {
		name,
		fromDir,
		outDir,
		planPath: outPlanPath,
		planSha256,
		requiresApproval: true,
		approvalCommand: `harness plan factory ${name} --approve <commit> --out ${dirname(outPlanPath)}`,
		replay
	};
}
