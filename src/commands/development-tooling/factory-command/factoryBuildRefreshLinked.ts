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
const VALID_MAC_ITEM_ID = 'ab12cd';
const VALID_MAC_ITEM_ID_RE = /^[a-z0-9]{6,10}$/;
const INPUT_FAILURE_RE = /invalid[-_\s]?input|extra[-_\s]?field|unexpected|pattern|trimming|blank|missing/i;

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
	originalPlanSha256: string;
	originalReceiptSha256: string | null;
	planSha256: string;
	requiresApproval: true;
	approvalCommand: string;
	replay: ReplayJudgeResult;
}

interface DesignStepLike {
	id: string;
	inputs?: string[];
	outputs?: string[];
	outsideActions?: string[];
}

function sha256Bytes(bytes: Buffer | string): string {
	return createHash('sha256').update(bytes).digest('hex');
}

function assertDistinctPath(fromPath: string, toPath: string, label: string): void {
	if (toPath === fromPath || toPath.startsWith(fromPath + sep)) {
		throw new ExpectedCliError(`${label} (${toPath}) must be a distinct new path outside ${fromPath}.`);
	}
}

function isFailureRow(row: FactoryJudgeRow): boolean {
	return row.lane === 'failure' || row.scenario === 'failure';
}

function sameSet(a: readonly string[], b: readonly string[]): boolean {
	const sa = [...new Set(a)].sort();
	const sb = [...new Set(b)].sort();
	return sa.length === sb.length && sa.every((v, i) => v === sb[i]);
}

function verifyPartContractAgainstDesign(
	part: FactoryPlannedPart,
	operation: string,
	step: DesignStepLike | undefined
): void {
	if (!step) {
		throw new ExpectedCliError(`Design mismatch: step "${part.stepId}" is missing from factory.json.`);
	}
	if (Array.isArray(step.inputs) && !sameSet(part.contract.inputs, step.inputs)) {
		throw new ExpectedCliError(
			`Design mismatch on ${part.stepId}: plan inputs [${part.contract.inputs.join(', ')}] != design inputs [${step.inputs.join(', ')}].`
		);
	}
	if (Array.isArray(step.outputs) && !sameSet(part.contract.outputs, step.outputs)) {
		throw new ExpectedCliError(
			`Design mismatch on ${part.stepId}: plan outputs [${part.contract.outputs.join(', ')}] != design outputs [${step.outputs.join(', ')}].`
		);
	}
	const expectedAction = LINKED_TRACKER_SHAPES[operation].action;
	if (!Array.isArray(step.outsideActions) || !step.outsideActions.includes(expectedAction)) {
		throw new ExpectedCliError(
			`Design mismatch on ${part.stepId}: expected outsideActions to include "${expectedAction}".`
		);
	}
}

function validScopedInput(
	operation: string,
	existingSample?: Record<string, unknown>
): Record<string, unknown> {
	if (operation === 'ReadTasksBoardLinked') {
		const rawCol = typeof existingSample?.column === 'string' ? existingSample.column : undefined;
		if (!rawCol) return {};
		const offset = typeof existingSample?.offset === 'number' ? existingSample.offset : 0;
		const limit = typeof existingSample?.limit === 'number' ? existingSample.limit : 20;
		return { column: rawCol, offset, limit };
	}
	if (operation === 'ReadTaskDetailLinked') {
		const itemId =
			typeof existingSample?.itemId === 'string' && VALID_MAC_ITEM_ID_RE.test(existingSample.itemId)
				? existingSample.itemId
				: VALID_MAC_ITEM_ID;
		return { itemId };
	}
	if (operation === 'SubmitAnswerLinked') {
		const id = typeof existingSample?.id === 'string' && existingSample.id.trim() ? existingSample.id : SAMPLE_UUID;
		const itemId =
			typeof existingSample?.itemId === 'string' && VALID_MAC_ITEM_ID_RE.test(existingSample.itemId)
				? existingSample.itemId
				: VALID_MAC_ITEM_ID;
		const out: Record<string, unknown> = {
			id,
			agentId: typeof existingSample?.agentId === 'string' ? existingSample.agentId : 'agent-1',
			itemId,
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

function scriptedFailureSample(
	operation: string,
	action: string,
	row: FactoryJudgeRow,
	existingSample?: Record<string, unknown>
): Record<string, unknown> {
	const existingActions = existingSample?.$actions as Record<string, { error?: string }> | undefined;
	const existingError = existingActions?.[action]?.error;
	const hint = `${row.id} ${row.description}`;
	if (!existingError && INPUT_FAILURE_RE.test(hint)) {
		if (/extra/i.test(hint)) {
			return operation === 'ReadTaskDetailLinked'
				? { itemId: VALID_MAC_ITEM_ID, unexpected: true }
				: { unexpected: true };
		}
		return operation === 'ReadTaskDetailLinked' ? { itemId: ' bad id ' } : { unexpected: true };
	}
	const errorCode =
		existingError ?? (/unauth/i.test(hint) ? 'UNAUTHENTICATED' : 'MAC_UNREACHABLE');
	return {
		...validScopedInput(operation, existingSample),
		$actions: { [action]: { error: errorCode } }
	};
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
		const itemId = typeof input.itemId === 'string' ? input.itemId : VALID_MAC_ITEM_ID;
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
	planName: string,
	designStep: DesignStepLike | undefined,
	existingSamples: Record<string, Record<string, unknown>>
): { part: FactoryPlannedPart; samples: Record<string, Record<string, unknown>> } {
	const operation = linkedOperationForPart(part, planName);
	if (!operation || !Object.hasOwn(LINKED_TRACKER_SHAPES, operation)) {
		throw new ExpectedCliError(`Part ${part.name} (${part.unitId}) is not a known linked Tracker operation.`);
	}
	verifyPartContractAgainstDesign(part, operation, designStep);
	const action = LINKED_TRACKER_SHAPES[operation].action;
	const samples: Record<string, Record<string, unknown>> = {};
	const nextRows: FactoryJudgeRow[] = part.judgeRows.map((row) => {
		if (isFailureRow(row)) {
			samples[row.id] = scriptedFailureSample(operation, action, row, existingSamples[row.id]);
			const { actionReplies: _drop, ...cleanRow } = row;
			return cleanRow;
		}
		const input = validScopedInput(operation, existingSamples[row.id]);
		const derived = deriveRowActionReplies(part, row, designStep?.outsideActions ?? [action]);
		const baseReply = derived?.[action];
		if (!baseReply) {
			throw new ExpectedCliError(`Unable to derive canonical reply for ${operation} row ${row.id}.`);
		}
		const projected = projectReplyForInput(operation, row, input, baseReply);
		samples[row.id] = { ...input, $actions: { [action]: { reply: projected } } };
		return { ...row, actionReplies: { [action]: projected } };
	});
	return { part: { ...part, judgeRows: nextRows }, samples };
}

/**
 * Deterministically re-plan canonical linked actionReplies + samples into a DISTINCT new
 * output folder (zero model calls, preserves original receipts & coverage, verifies part.contract
 * against current design, requires explicit new approval) and replays the real step judge.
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
	if (!existsSync(designPath)) throw new ExpectedCliError(`Design file not found: ${designPath}`);
	const origPlanBytes = readFileSync(srcPlanPath);
	const originalPlanSha256 = sha256Bytes(origPlanBytes);
	const plan = JSON.parse(origPlanBytes.toString('utf8')) as FactoryPlanReceipt;
	const design = JSON.parse(readFileSync(designPath, 'utf8')) as { steps?: DesignStepLike[] };
	const designByStep = new Map((design.steps ?? []).map((s) => [s.id, s]));
	mkdirSync(outDir, { recursive: true });
	const origReceiptPath = join(fromDir, 'receipt.json');
	let originalReceiptSha256: string | null = null;
	if (existsSync(origReceiptPath)) {
		originalReceiptSha256 = sha256Bytes(readFileSync(origReceiptPath));
		copyFileSync(origReceiptPath, join(outDir, 'original-receipt.json'));
	}
	const nextParts: FactoryPlannedPart[] = [];
	for (const part of plan.parts) {
		const srcStepDir = join(fromDir, 'steps', part.stepId);
		const dstStepDir = join(outDir, 'steps', part.stepId);
		const srcCode = join(srcStepDir, `${part.stepId}.ts`);
		if (!existsSync(srcCode)) throw new ExpectedCliError(`Step file not found: ${srcCode}`);
		const existingSamples = existsSync(join(srcStepDir, 'samples.json'))
			? (JSON.parse(readFileSync(join(srcStepDir, 'samples.json'), 'utf8')) as Record<string, Record<string, unknown>>)
			: {};
		const refreshed = buildRefreshedPart(part, plan.name, designByStep.get(part.stepId), existingSamples);
		nextParts.push(refreshed.part);
		mkdirSync(dstStepDir, { recursive: true });
		copyFileSync(srcCode, join(dstStepDir, `${part.stepId}.ts`));
		writeFileSync(join(dstStepDir, 'samples.json'), JSON.stringify(refreshed.samples, null, 2) + '\n');
		writeFileSync(join(dstStepDir, 'judge-rows.json'), JSON.stringify(refreshed.part.judgeRows, null, 2) + '\n');
	}
	const updatedPlan: FactoryPlanReceipt = {
		...plan,
		parts: nextParts,
		coverage: plan.coverage,
		approvalHash: computeApprovalHash(nextParts),
		judgeContentHash: computeJudgeContentHash(nextParts)
	};
	const planText = JSON.stringify(updatedPlan, null, 2) + '\n';
	mkdirSync(dirname(outPlanPath), { recursive: true });
	writeFileSync(outPlanPath, planText);
	const planSha256 = sha256Bytes(planText);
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
		originalPlanSha256,
		originalReceiptSha256,
		planSha256,
		requiresApproval: true,
		approvalCommand: `harness plan factory ${name} --approve <commit> --out ${dirname(outPlanPath)}`,
		replay
	};
}
