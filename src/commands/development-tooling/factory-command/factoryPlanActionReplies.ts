// @harness-uid u_kw7hf3onif
import { ExpectedCliError } from '../../../core/errors';
import { liveActionShape } from './factoryActionShapes';
import { linkedOperationForPart } from './factoryActionShapesCatalog';
import type { FactoryJudgeRow, FactoryPlannedPart } from './factoryPlan.types';

const DATA_OR_DEVICE_ACTION_RE =
	/^(?:d1|tracker|device|linked):(?:read|write|answer|send|list|query|update|delete|sync)(?:-[a-z0-9-]+)?$/i;

/** Outside data or device-connection read/write/answer actions declared on a planned part. */
export function dataActionsForPart(
	part: FactoryPlannedPart,
	declaredOutsideActions?: string[]
): string[] {
	const raw =
		declaredOutsideActions !== undefined
			? declaredOutsideActions
			: part.designRowsCovered
					.filter((row) => row.startsWith('permission:'))
					.map((row) => row.slice('permission:'.length));
	return [...new Set(raw.filter((action) => DATA_OR_DEVICE_ACTION_RE.test(action)))];
}

/** Expected top-level reply keys for an action: live adapter contract when fixed, else part outputs. */
export function replyKeysForAction(
	action: string,
	outputs: string[],
	operation?: string
): string[] {
	if (action.startsWith('d1:')) return [...outputs];
	const live = liveActionShape(action, operation);
	return live && live.returns.length > 0 ? [...live.returns] : [...outputs];
}

function isNonFailureRow(row: FactoryJudgeRow): boolean {
	return row.lane !== 'failure' && row.scenario !== 'failure';
}

function sampleValueForKey(key: string, outputs: string[], operation?: string): unknown {
	if (key === 'ok') return true;
	if (key === 'item') return 'item-sample-1';
	if (key === 'id') return '00000000-0000-4000-8000-000000000001';
	if (key === 'status') {
		return operation === 'SubmitAnswerLinked' || operation === 'SendChiefMessageLinked'
			? 'sent'
			: 'ready';
	}
	if (key === 'messageId') return 'ab12cd34ef-01234567';
	if (key === 'total') return 1;
	if (key === 'readAt' || key === 'changedAt') return '2026-01-01T00:00:00.000Z';
	if (key === 'asks') {
		return [
			{
				itemId: 'ef34gh',
				agentId: 'agent-1',
				agentName: 'Sample Agent',
				title: 'Sample question for review',
				question: 'Proceed with sample release?',
				options: [{ label: 'Approve', effect: 'Continues sample release', recommended: true }],
				since: '2026-01-01T00:00:00.000Z'
			}
		];
	}
	if (key === 'agents') {
		return [
			{
				id: 'agent-1',
				name: 'Sample Agent',
				task: 'Reviewing sample task',
				since: '2026-01-01T00:00:00.000Z',
				state: 'working',
				sessions: 1,
				tasks: [],
				subAgents: { sessions: 0, tasks: [] },
				itemId: 'ab12cd',
				machine: 'mac-1',
				model: 'model-1',
				question: null,
				messages: []
			}
		];
	}
	if (key === 'task') {
		return {
			card: {
				column: 'todo',
				kind: 'task',
				project: 'project-1',
				row: {
					key: 'ab12cd',
					itemId: 'ab12cd',
					title: 'Sample task',
					state: 'queued',
					outcome: null,
					status: 'open',
					stage: null,
					now: null,
					owner: null,
					computer: null,
					model: null,
					startedAt: null,
					updatedAt: '2026-01-01T00:00:00.000Z'
				}
			},
			notes: [{ at: '2026-01-01T00:00:00.000Z', text: 'Sample note' }],
			ask: null
		};
	}
	if (key === 'columns') return [{ column: 'needs-you', cards: [], offset: 0, total: 0 }];
	if (key === 'messages') {
		return [
			{
				id: 'qr90st',
				text: 'Sample status update',
				at: '2026-01-01T00:00:00.000Z',
				from: 'agent'
			}
		];
	}
	if (key === 'plans') {
		return [
			{
				id: 'mn78op',
				title: 'Sample plan',
				project: 'project-1',
				state: 'draft',
				updatedAt: '2026-01-01T00:00:00.000Z',
				total: 1,
				done: 0,
				steps: [{ id: 'uv12wx', title: 'First step', done: false }]
			}
		];
	}
	if (key === 'reminders') {
		return [
			{
				itemId: 'ij56kl',
				title: 'Sample reminder',
				at: '2026-01-01T09:00:00.000Z',
				repeats: null,
				updatedAt: '2026-01-01T00:00:00.000Z'
			}
		];
	}
	if (operation) {
		throw new ExpectedCliError(`No canonical producer fixture defined for key "${key}" in linked operation "${operation}".`);
	}
	if (key === 'content') {
		return outputs.some((out) => /ask|question/i.test(out))
			? JSON.stringify([
					{
						id: 'ask-sample-1',
						title: 'Sample question for review',
						status: 'open',
						createdAt: '2026-01-01T00:00:00.000Z'
					}
				])
			: 'sample-content';
	}
	return `${key}-sample`;
}

/** Derive default scripted replies for data/device actions from the action contract (invented values only). */
export function deriveRowActionReplies(
	part: FactoryPlannedPart,
	row: FactoryJudgeRow,
	declaredOutsideActions?: string[]
): Record<string, Record<string, unknown>> | undefined {
	if (!isNonFailureRow(row)) return undefined;
	const actions = dataActionsForPart(part, declaredOutsideActions);
	if (actions.length === 0) return undefined;
	const operation = linkedOperationForPart(part);
	const entries: Array<[string, Record<string, unknown>]> = [];
	for (const action of actions) {
		const keys = replyKeysForAction(action, part.contract.outputs, operation);
		if (keys.length === 0) continue;
		const reply = Object.fromEntries(
			keys.map((key) => [key, sampleValueForKey(key, part.contract.outputs, operation)])
		);
		entries.push([action, reply]);
	}
	return entries.length > 0 ? Object.fromEntries(entries) : undefined;
}

/** Prompt guidance requiring exact data/device action reply keys matching the action contract. */
export function dataActionReplyGuidance(
	part: FactoryPlannedPart,
	declaredOutsideActions?: string[]
): string[] {
	const actions = dataActionsForPart(part, declaredOutsideActions);
	if (actions.length === 0) return [];
	const operation = linkedOperationForPart(part);
	const lines: string[] = [];
	for (const action of actions) {
		const keys = replyKeysForAction(action, part.contract.outputs, operation);
		if (keys.length === 0) continue;
		lines.push(
			`For data/device action "${action}", every non-failure testRow/sample MUST include actionReplies["${action}"] / $actions["${action}"].reply with exact top-level keys ${JSON.stringify(keys)} (invented sample values only, never real user data).`
		);
	}
	return lines;
}

/** Refuse missing or mismatched keys in scripted data/device action replies before model calls. */
export function validateDataActionReplies(
	part: FactoryPlannedPart,
	outputs: string[],
	rows: FactoryJudgeRow[],
	declaredOutsideActions?: string[]
): void {
	const actions = dataActionsForPart(part, declaredOutsideActions);
	if (actions.length === 0) return;
	const operation = linkedOperationForPart(part);
	for (const row of rows) {
		if (!isNonFailureRow(row)) continue;
		for (const action of actions) {
			const expected = replyKeysForAction(action, outputs, operation);
			if (expected.length === 0) continue;
			const reply = row.actionReplies?.[action];
			if (!reply || typeof reply !== 'object' || Array.isArray(reply)) {
				throw new ExpectedCliError(
					`bad-row: row ${row.id} of ${part.unitId} is missing scripted actionReplies["${action}"] for outputs [${expected.join(', ')}].`
				);
			}
			const missing = expected.filter((key) => !(key in reply));
			if (missing.length > 0) {
				throw new ExpectedCliError(
					`bad-row: row ${row.id} of ${part.unitId} actionReplies["${action}"] is missing declared output keys [${missing.join(', ')}] (expected [${expected.join(', ')}]).`
				);
			}
			const wrong = Object.keys(reply).filter((key) => !expected.includes(key));
			if (wrong.length > 0) {
				throw new ExpectedCliError(
					`bad-row: row ${row.id} of ${part.unitId} actionReplies["${action}"] has wrong keys [${wrong.join(', ')}] (expected [${expected.join(', ')}]).`
				);
			}
		}
	}
}

/** Preflight every planned part in a factory before any wave starts. */
export function validatePlanActionReplies(
	parts: FactoryPlannedPart[],
	outsideByStep: Map<string, string[] | undefined>
): void {
	for (const part of parts) {
		validateDataActionReplies(
			part,
			part.contract.outputs,
			part.judgeRows,
			outsideByStep.get(part.stepId)
		);
	}
}
