import { describe, expect, test } from 'vitest';
import { failureVerdict } from '../src/commands/development-tooling/factory-command/factoryBuildRows';
import type { FactoryJudgeRow, FactoryPlannedPart } from '../src/commands/development-tooling/factory-command/factoryPlan.types';

function makePart(
	name: string,
	responsibility: string,
	outputs: string[],
	errors: string[],
	unitId = `adapter.${name.toLowerCase()}`
): FactoryPlannedPart {
	return {
		name,
		stepId: name.toLowerCase(),
		unitId,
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

describe('factoryBuildRows failureVerdict (scoped linked parts, actionRequestReason, strict transport unavailable)', () => {
	test('ReadOpenAsksLinked resolves via linkedOperationForPart when part.name is ReadOpenAsks and unitId carries readopenaskslinked', () => {
		const asksRead = makePart(
			'ReadOpenAsks',
			"Guard or Tracker failure returns { status: 'unavailable' }.",
			['status', 'asks', 'total', 'readAt'],
			['INVALID_INPUT'],
			'adapter.readopenaskslinked-read-open-asks'
		);
		const goodCtx = {
			input: {},
			actions: { 'tracker:read': { error: 'TRACKER_UNAVAILABLE' } },
			trackerCalls: [{ key: 'tracker:read', request: { operation: 'ReadOpenAsksLinked' }, failed: true }]
		};
		expect(failureVerdict(asksRead, FAILURE_ROW, { value: { status: 'unavailable' } }, goodCtx).passed).toBe(true);
		// Throwing INVALID_INPUT on transport failure when { status: 'unavailable' } is declared -> FAIL
		expect(
			failureVerdict(asksRead, FAILURE_ROW, { error: { code: 'INVALID_INPUT', message: 'bad' } }, goodCtx).passed
		).toBe(false);
	});

	test('ReadChiefMessagesLinked (wrapped contract) accepts exact { result: { status: "unavailable" } } and enforces actionRequestReason', () => {
		const chiefRead = makePart(
			'ReadChiefMessagesLinked',
			"Guard or Tracker failure returns only { status: 'unavailable' }.",
			['result'],
			['INVALID_INPUT']
		);
		const goodCtx = {
			input: {},
			actions: { 'tracker:read': { error: 'TRACKER_UNAVAILABLE' } },
			trackerCalls: [{ key: 'tracker:read', request: { operation: 'ReadChiefMessagesLinked' }, failed: true }]
		};
		expect(failureVerdict(chiefRead, FAILURE_ROW, { value: { result: { status: 'unavailable' } } }, goodCtx).passed).toBe(true);

		// Throwing INVALID_INPUT on transport failure -> FAIL
		expect(
			failureVerdict(chiefRead, FAILURE_ROW, { error: { code: 'INVALID_INPUT', message: 'bad' } }, goodCtx).passed
		).toBe(false);
		// Extra field { item, operation } rejected by actionRequestReason -> FAIL
		expect(
			failureVerdict(chiefRead, FAILURE_ROW, { value: { result: { status: 'unavailable' } } }, {
				...goodCtx,
				trackerCalls: [{ key: 'tracker:read', request: { item: 'x', operation: 'ReadChiefMessagesLinked' }, failed: true }]
			}).passed
		).toBe(false);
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
		expect(failureVerdict(chiefRead, FAILURE_ROW, { value: { result: { status: 'unavailable' } } }, { ...goodCtx, trackerCalls: [{ key: 'tracker:read', request: { operation: 'OtherOp' }, failed: true }] }).passed).toBe(false);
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
			trackerCalls: [{ key: 'tracker:read', request: { operation: 'ReadPlansLinked' }, failed: true }]
		};
		expect(failureVerdict(plansRead, FAILURE_ROW, { value: { status: 'unavailable' } }, goodCtx).passed).toBe(true);
		// Wrong wrapper ({ result }) on flat contract -> FAIL
		expect(failureVerdict(plansRead, FAILURE_ROW, { value: { result: { status: 'unavailable' } } }, goodCtx).passed).toBe(false);
	});

	test('SendChiefMessageLinked NEVER allows outcome; SubmitAnswerLinked allows declared outcome:unconfirmed and requires valid write request', () => {
		const chiefWrite = makePart(
			'SendChiefMessageLinked',
			"Return { id, status: 'sent' | 'refused' | 'unconfirmed' }.",
			['id', 'status'],
			['INVALID_INPUT']
		);
		const validChiefReq = {
			operation: 'SendChiefMessageLinked',
			id: 'msg-1',
			agentId: 'chief',
			itemId: 'cos',
			kind: 'chief-message',
			question: null,
			text: 'hello'
		};
		const chiefCtx = {
			input: { id: 'msg-1' },
			actions: { 'tracker:write': { error: 'TIMEOUT' } },
			trackerCalls: [{ key: 'tracker:write', request: validChiefReq, failed: true }]
		};
		expect(failureVerdict(chiefWrite, FAILURE_ROW, { value: { id: 'msg-1', status: 'unconfirmed' } }, chiefCtx).passed).toBe(true);
		// Missing id in captured write request -> FAIL via actionRequestReason
		const { id: _omitted, ...missingIdReq } = validChiefReq;
		expect(
			failureVerdict(chiefWrite, FAILURE_ROW, { value: { id: 'msg-1', status: 'unconfirmed' } }, {
				...chiefCtx,
				trackerCalls: [{ key: 'tracker:write', request: missingIdReq, failed: true }]
			}).passed
		).toBe(false);
		// NEVER allow outcome on Chief
		expect(failureVerdict(chiefWrite, FAILURE_ROW, { value: { id: 'msg-1', status: 'unconfirmed', outcome: 'unconfirmed' } }, chiefCtx).passed).toBe(false);

		const answerWrite = makePart(
			'SubmitAnswerLinked',
			"Return { id, status: 'sent' | 'refused' | 'unconfirmed', outcome? }.",
			['id', 'status', 'outcome'],
			['INVALID_INPUT']
		);
		const validAnsReq = {
			operation: 'SubmitAnswerLinked',
			id: 'ans-1',
			agentId: 'agent-1',
			itemId: 'item-1',
			question: 'Proceed?',
			text: 'Yes'
		};
		const ansCtx = {
			input: { id: 'ans-1' },
			actions: { 'tracker:write': { error: 'TIMEOUT' } },
			trackerCalls: [{ key: 'tracker:write', request: validAnsReq, failed: true }]
		};
		expect(failureVerdict(answerWrite, FAILURE_ROW, { value: { id: 'ans-1', status: 'unconfirmed', outcome: 'unconfirmed' } }, ansCtx).passed).toBe(true);
		expect(failureVerdict(answerWrite, FAILURE_ROW, { value: { id: 'wrong', status: 'unconfirmed' } }, ansCtx).passed).toBe(false);
	});

	test('unrecognized part and invalid-input rows MUST still throw declared errors', () => {
		const genericPart = makePart('SomeOtherFactory', "Returns { status: 'unavailable' }.", ['result'], ['INVALID_INPUT']);
		const ctx = {
			input: {},
			actions: { 'tracker:read': { error: 'ERR' } },
			trackerCalls: [{ key: 'tracker:read', request: { operation: 'SomeOtherFactory' }, failed: true }]
		};
		expect(failureVerdict(genericPart, FAILURE_ROW, { value: { result: { status: 'unavailable' } } }, ctx).passed).toBe(false);

		const chiefRead = makePart('ReadChiefMessagesLinked', "Returns { status: 'unavailable' }.", ['result'], ['INVALID_INPUT']);
		expect(failureVerdict(chiefRead, { ...FAILURE_ROW, id: 'step:invalid-input' }, { value: { result: { status: 'unavailable' } } }, { input: { bad: 1 }, trackerCalls: [] }).passed).toBe(false);
		expect(failureVerdict(chiefRead, { ...FAILURE_ROW, id: 'step:invalid-input' }, { error: { code: 'INVALID_INPUT', message: 'bad' } }).passed).toBe(true);
	});
});
