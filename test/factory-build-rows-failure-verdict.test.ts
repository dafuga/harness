import { describe, expect, test } from 'vitest';
import { failureVerdict } from '../src/commands/development-tooling/factory-command/factoryBuildRows';
import type { FactoryJudgeRow, FactoryPlannedPart } from '../src/commands/development-tooling/factory-command/factoryPlan.types';

function makePart(name: string, responsibility: string, outputs: string[], errors: string[]): FactoryPlannedPart {
	return {
		name,
		stepId: name.toLowerCase(),
		unitId: `adapter.${name.toLowerCase()}`,
		unitKind: 'adapter',
		reuseMark: 'factory-specific',
		contract: { responsibility, inputs: [], outputs, errors },
		dependsOn: [],
		designRowsCovered: [],
		judgeRows: [],
		proof: 'failure'
	};
}

const FAILURE_ROW: FactoryJudgeRow = {
	id: 'step:failure',
	lane: 'failure',
	description: 'Tracker failure',
	scenario: 'failure',
	checkMode: 'contract',
	inputs: []
};

describe('factoryBuildRows failureVerdict (scoped linked parts, exact op, strict wrapper, Chief no outcome)', () => {
	test('ReadChiefMessagesLinked (wrapped contract) accepts exact { result: { status: "unavailable" } } on single failed op call only', () => {
		const chiefRead = makePart(
			'ReadChiefMessagesLinked',
			"Guard or Tracker failure returns only { status: 'unavailable' }.",
			['result'],
			['INVALID_INPUT']
		);
		const goodCtx = {
			input: {},
			actions: { 'tracker:read': { error: 'TRACKER_UNAVAILABLE' } },
			trackerCalls: [{ key: 'tracker:read', operation: 'ReadChiefMessagesLinked', failed: true }]
		};
		expect(failureVerdict(chiefRead, FAILURE_ROW, { value: { result: { status: 'unavailable' } } }, goodCtx).passed).toBe(true);

		// Wrong wrapper (flat instead of { result }) -> FAIL
		expect(failureVerdict(chiefRead, FAILURE_ROW, { value: { status: 'unavailable' } }, goodCtx).passed).toBe(false);
		// Generic item/content despite failed read -> FAIL
		expect(failureVerdict(chiefRead, FAILURE_ROW, { value: { result: { content: 'sample-content' } } }, goodCtx).passed).toBe(false);
		expect(failureVerdict(chiefRead, FAILURE_ROW, { value: { result: { item: 'item-1' } } }, goodCtx).passed).toBe(false);
		// Extra fields -> FAIL
		expect(failureVerdict(chiefRead, FAILURE_ROW, { value: { result: { status: 'unavailable', messages: [] } } }, goodCtx).passed).toBe(false);
		// No call, two calls, or wrong operation -> FAIL
		expect(failureVerdict(chiefRead, FAILURE_ROW, { value: { result: { status: 'unavailable' } } }, { ...goodCtx, trackerCalls: [] }).passed).toBe(false);
		expect(failureVerdict(chiefRead, FAILURE_ROW, { value: { result: { status: 'unavailable' } } }, { ...goodCtx, trackerCalls: [goodCtx.trackerCalls[0], goodCtx.trackerCalls[0]] }).passed).toBe(false);
		expect(failureVerdict(chiefRead, FAILURE_ROW, { value: { result: { status: 'unavailable' } } }, { ...goodCtx, trackerCalls: [{ key: 'tracker:read', operation: 'OtherOp', failed: true }] }).passed).toBe(false);
		// Non-failure scenario (refused-action) -> FAIL
		expect(failureVerdict(chiefRead, { ...FAILURE_ROW, scenario: 'refused-action' }, { value: { result: { status: 'unavailable' } } }, goodCtx).passed).toBe(false);
	});

	test('ReadPlansLinked (flat contract) accepts exact flat { status: "unavailable" } and rejects wrapped { result }', () => {
		const plansRead = makePart(
			'ReadPlansLinked',
			"Return { status: 'unavailable' } on source/guard failure.",
			['status', 'plans', 'total', 'readAt', 'changedAt'],
			['INVALID_INPUT']
		);
		const goodCtx = {
			input: {},
			actions: { 'tracker:read': { error: 'TRACKER_UNAVAILABLE' } },
			trackerCalls: [{ key: 'tracker:read', operation: 'ReadPlansLinked', failed: true }]
		};
		expect(failureVerdict(plansRead, FAILURE_ROW, { value: { status: 'unavailable' } }, goodCtx).passed).toBe(true);
		// Wrong wrapper ({ result }) on flat contract -> FAIL
		expect(failureVerdict(plansRead, FAILURE_ROW, { value: { result: { status: 'unavailable' } } }, goodCtx).passed).toBe(false);
	});

	test('SendChiefMessageLinked NEVER allows outcome; SubmitAnswerLinked allows declared outcome:unconfirmed for matching id', () => {
		const chiefWrite = makePart(
			'SendChiefMessageLinked',
			"Return { id, status: 'sent' | 'refused' | 'unconfirmed' }.",
			['id', 'status'],
			['INVALID_INPUT']
		);
		const chiefCtx = {
			input: { id: 'msg-1' },
			actions: { 'tracker:write': { error: 'TIMEOUT' } },
			trackerCalls: [{ key: 'tracker:write', operation: 'SendChiefMessageLinked', failed: true }]
		};
		expect(failureVerdict(chiefWrite, FAILURE_ROW, { value: { id: 'msg-1', status: 'unconfirmed' } }, chiefCtx).passed).toBe(true);
		// NEVER allow outcome on Chief
		expect(failureVerdict(chiefWrite, FAILURE_ROW, { value: { id: 'msg-1', status: 'unconfirmed', outcome: 'unconfirmed' } }, chiefCtx).passed).toBe(false);

		const answerWrite = makePart(
			'SubmitAnswerLinked',
			"Return { id, status: 'sent' | 'refused' | 'unconfirmed', outcome? }.",
			['id', 'status', 'outcome'],
			['INVALID_INPUT']
		);
		const ansCtx = {
			input: { id: 'ans-1' },
			actions: { 'tracker:write': { error: 'TIMEOUT' } },
			trackerCalls: [{ key: 'tracker:write', operation: 'SubmitAnswerLinked', failed: true }]
		};
		expect(failureVerdict(answerWrite, FAILURE_ROW, { value: { id: 'ans-1', status: 'unconfirmed', outcome: 'unconfirmed' } }, ansCtx).passed).toBe(true);
		expect(failureVerdict(answerWrite, FAILURE_ROW, { value: { id: 'wrong', status: 'unconfirmed' } }, ansCtx).passed).toBe(false);
	});

	test('unrecognized part and invalid-input rows MUST still throw declared errors', () => {
		const genericPart = makePart('SomeOtherFactory', "Returns { status: 'unavailable' }.", ['result'], ['INVALID_INPUT']);
		const ctx = {
			input: {},
			actions: { 'tracker:read': { error: 'ERR' } },
			trackerCalls: [{ key: 'tracker:read', operation: 'SomeOtherFactory', failed: true }]
		};
		expect(failureVerdict(genericPart, FAILURE_ROW, { value: { result: { status: 'unavailable' } } }, ctx).passed).toBe(false);

		const chiefRead = makePart('ReadChiefMessagesLinked', "Returns { status: 'unavailable' }.", ['result'], ['INVALID_INPUT']);
		expect(failureVerdict(chiefRead, { ...FAILURE_ROW, id: 'step:invalid-input' }, { value: { result: { status: 'unavailable' } } }, { input: { bad: 1 }, trackerCalls: [] }).passed).toBe(false);
		expect(failureVerdict(chiefRead, { ...FAILURE_ROW, id: 'step:invalid-input' }, { error: { code: 'INVALID_INPUT', message: 'bad' } }).passed).toBe(true);
	});
});
