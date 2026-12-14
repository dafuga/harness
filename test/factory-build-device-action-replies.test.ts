import { describe, expect, it, vi } from 'vitest';
import { actionShapeReason } from '../src/commands/development-tooling/factory-command/factoryActionShapes';
import { buildFactoryTaskPrompt } from '../src/commands/development-tooling/factory-command/factoryBuildJudge';
import { rowInput } from '../src/commands/development-tooling/factory-command/factoryBuildRowSamples';
import { createFakeIssueOpener } from '../src/commands/development-tooling/factory-command/factoryBuildIssue';
import { buildSingleStep } from '../src/commands/development-tooling/factory-command/factoryBuildStep';
import {
	dataActionReplyGuidance,
	dataActionsForPart,
	deriveRowActionReplies,
	replyKeysForAction,
	validateDataActionReplies
} from '../src/commands/development-tooling/factory-command/factoryPlanActionReplies';
import { partContractReply } from '../src/commands/development-tooling/factory-command/factoryPlanContracts';
import { parsePartContractReply } from '../src/commands/development-tooling/factory-command/factoryPlanNormalize';
import type { FactoryPlannedPart } from '../src/commands/development-tooling/factory-command/factoryPlan.types';

/** Exact ReadOpenAsksLinked part shape from build 103555 (crc98g). */
function readOpenAsksLinkedPart(): FactoryPlannedPart {
	return {
		name: 'ReadOpenAsks',
		stepId: 'read-open-asks',
		unitId: 'adapter.readopenaskslinked-read-open-asks',
		unitKind: 'adapter',
		reuseMark: 'factory-specific',
		contract: {
			responsibility:
				'Read open structured asks from the linked computer Tracker via readShownItems(fetcher).',
			inputs: ['items', 'now'],
			outputs: ['status', 'asks', 'total', 'readAt'],
			errors: []
		},
		dependsOn: [],
		designRowsCovered: [
			'step:read-open-asks',
			'permission:tracker:read',
			'failure:tracker:read',
			'flow:read-open-asks',
			'transition:waiting->reading',
			'transition:reading->ready',
			'transition:reading->unavailable'
		],
		judgeRows: [
			{
				id: 'read-open-asks:call',
				lane: 'call',
				description:
					'Verify read-open-asks returns declared outputs [status, asks, total, readAt] for valid inputs.',
				scenario: 'success',
				checkMode: 'contract',
				inputs: ['items', 'now'],
				expectedOutputFields: ['status', 'asks', 'total', 'readAt']
			},
			{
				id: 'read-open-asks:failure',
				lane: 'failure',
				description: 'Verify read-open-asks honors failurePolicy (stop) on error.',
				scenario: 'failure',
				checkMode: 'contract',
				inputs: []
			},
			{
				id: 'read-open-asks:transition',
				lane: 'transition',
				description: 'Verify state machine transitions reach terminal states [ready, unavailable].',
				scenario: 'transition',
				checkMode: 'contract',
				inputs: []
			},
			{
				id: 'read-open-asks:flow-replay',
				lane: 'flow-replay',
				description: 'Replay declared factory flows end-to-end against ReadOpenAsksLinked.',
				scenario: 'success',
				checkMode: 'contract',
				inputs: []
			}
		],
		proof: 'call, failure, transition, flow-replay'
	};
}

function makeDevicePart(
	name: string,
	stepId: string,
	action: string,
	outputs: string[]
): FactoryPlannedPart {
	return {
		name,
		stepId,
		unitId: `adapter.${name.toLowerCase()}-${stepId}`,
		unitKind: 'adapter',
		reuseMark: 'factory-specific',
		contract: {
			responsibility: `Execute ${name} via ${action}.`,
			inputs: ['item', 'body'],
			outputs,
			errors: ['UNAVAILABLE']
		},
		dependsOn: [],
		designRowsCovered: [`step:${stepId}`, `permission:${action}`, `failure:${action}`],
		judgeRows: [
			{
				id: `${stepId}:call`,
				lane: 'call',
				description: `Return [${outputs.join(', ')}]`,
				scenario: 'success',
				checkMode: 'contract',
				inputs: ['item', 'body'],
				expectedOutputFields: [...outputs]
			},
			{
				id: `${stepId}:failure`,
				lane: 'failure',
				description: 'Throw declared error on failure',
				scenario: 'failure',
				checkMode: 'contract',
				inputs: []
			}
		],
		proof: 'call, failure'
	};
}

describe('crc98g: device-connection read/write/answer $actions reply generation and preflight', () => {
	it('refuses the unscripted 103555 ReadOpenAsksLinked call row in build preflight BEFORE any model call', async () => {
		const part = readOpenAsksLinkedPart();
		const caller = vi.fn();

		await expect(
			buildSingleStep({
				root: '/tmp/crc98g-preflight',
				outDir: '/tmp/crc98g-preflight/out',
				factoryName: 'ReadOpenAsksLinked',
				budgetUsd: 2,
				paid: false,
				modelLadder: [{ model: 'muse-ember-1.1', effort: 'medium' }],
				caller,
				issueOpener: createFakeIssueOpener(),
				part,
				wave: 0,
				outsideActions: ['tracker:read']
			})
		).rejects.toThrow(/bad-row:.*read-open-asks:call.*actionReplies\["tracker:read"\]/);

		expect(caller).not.toHaveBeenCalled();
	});

	it('derives invented actionReplies["tracker:read"] matching liveActionShape and seeds $actions on rowInput', () => {
		const part = readOpenAsksLinkedPart();
		expect(dataActionsForPart(part, ['tracker:read'])).toEqual(['tracker:read']);
		expect(replyKeysForAction('tracker:read', part.contract.outputs)).toEqual(['content']);

		const draft = partContractReply(part);
		const callRow = draft.testRows.find((row) => row.id === 'read-open-asks:call')!;
		const failRow = draft.testRows.find((row) => row.id === 'read-open-asks:failure')!;

		expect(callRow.actionReplies?.['tracker:read']).toBeDefined();
		expect(Object.keys(callRow.actionReplies!['tracker:read'])).toEqual(['content']);
		expect(String(callRow.actionReplies!['tracker:read'].content)).toContain('ask-sample-1');
		expect(failRow.actionReplies).toBeUndefined();

		const parsed = parsePartContractReply(part, draft);
		expect(parsed.testRows[0].actionReplies?.['tracker:read']).toEqual(
			callRow.actionReplies?.['tracker:read']
		);

		const seeded = rowInput(callRow, part.contract.inputs, {
			'read-open-asks:call': { items: [], now: '2026-01-01T00:00:00.000Z' }
		});
		const scripted = seeded.$actions as Record<string, { reply?: Record<string, unknown> }>;
		expect(scripted['tracker:read']).toEqual({ reply: callRow.actionReplies!['tracker:read'] });

		const shapeProblem = actionShapeReason(
			[{ action: 'tracker:read', request: { item: 'item-sample-1' } }],
			scripted
		);
		expect(shapeProblem).toBeUndefined();
	});

	it('does NOT emit d1:read instructions in buildFactoryTaskPrompt for ReadOpenAsksLinked (tracker:read)', () => {
		const part = readOpenAsksLinkedPart();
		const prompt = buildFactoryTaskPrompt(part, { outsideActions: ['tracker:read'] });

		expect(prompt).not.toContain('d1:read');
		expect(prompt).not.toContain('deps.d1');
		expect(prompt).toContain('tracker:read');
		expect(prompt).toContain('actionReplies["tracker:read"]');
		expect(prompt).toContain('["content"]');
		expect(prompt).toContain('invented sample values only');
	});

	it('still emits d1:read prompt and output-keyed actionReplies when ReadOpenAsks declares d1:read', () => {
		const part = readOpenAsksLinkedPart();
		part.designRowsCovered = ['step:read-open-asks', 'permission:d1:read', 'failure:d1:read'];
		const prompt = buildFactoryTaskPrompt(part, { outsideActions: ['d1:read'] });

		expect(prompt).toContain('deps.d1("read"');
		expect(replyKeysForAction('d1:read', part.contract.outputs)).toEqual([
			'status',
			'asks',
			'total',
			'readAt'
		]);
	});

	it('handles tracker:answer, tracker:write, device:read, and linked:answer generally', () => {
		const answerPart = makeDevicePart('AnswerOpenAsk', 'answer-open-ask', 'tracker:answer', [
			'ok',
			'item'
		]);
		const answerReplies = deriveRowActionReplies(answerPart, answerPart.judgeRows[0], [
			'tracker:answer'
		]);
		expect(answerReplies).toEqual({
			'tracker:answer': { ok: true, item: 'item-sample-1' }
		});
		expect(
			actionShapeReason(
				[{ action: 'tracker:answer', request: { item: 'item-sample-1', body: 'Yes' } }],
				{ 'tracker:answer': { reply: answerReplies!['tracker:answer'] } }
			)
		).toBeUndefined();
		expect(dataActionReplyGuidance(answerPart, ['tracker:answer'])[0]).toContain(
			'actionReplies["tracker:answer"]'
		);

		const deviceReadPart = makeDevicePart('ReadDeviceStatus', 'read-device-status', 'device:read', [
			'status',
			'readAt'
		]);
		const deviceReplies = deriveRowActionReplies(deviceReadPart, deviceReadPart.judgeRows[0], [
			'device:read'
		]);
		expect(deviceReplies).toEqual({
			'device:read': { status: 'ready', readAt: '2026-01-01T00:00:00.000Z' }
		});
		expect(() =>
			validateDataActionReplies(
				deviceReadPart,
				deviceReadPart.contract.outputs,
				deviceReadPart.judgeRows,
				['device:read']
			)
		).toThrow(/bad-row:.*actionReplies\["device:read"\]/);

		const linkedAnswerPart = makeDevicePart('SendLinkedAnswer', 'send-linked-answer', 'linked:answer', [
			'status',
			'ok'
		]);
		expect(dataActionsForPart(linkedAnswerPart, ['linked:answer'])).toEqual(['linked:answer']);
		expect(
			deriveRowActionReplies(linkedAnswerPart, linkedAnswerPart.judgeRows[0], ['linked:answer'])
		).toEqual({
			'linked:answer': { status: 'ready', ok: true }
		});
	});
});
