import { describe, expect, it } from 'vitest';
import {
	actionShapeLines,
	actionShapeReason,
	liveActionShape
} from '../src/commands/development-tooling/factory-command/factoryActionShapes';
import { linkedOperationForPart } from '../src/commands/development-tooling/factory-command/factoryActionShapesCatalog';
import {
	deriveRowActionReplies,
	validateDataActionReplies
} from '../src/commands/development-tooling/factory-command/factoryPlanActionReplies';
import type { FactoryJudgeRow, FactoryPlannedPart } from '../src/commands/development-tooling/factory-command/factoryPlan.types';

function makePart(
	name: string,
	stepId: string,
	action: 'tracker:read' | 'tracker:write',
	inputs: string[],
	outputs: string[]
): FactoryPlannedPart {
	return {
		name,
		stepId,
		unitId: `adapter.${name.toLowerCase()}-${stepId}`,
		unitKind: 'adapter',
		reuseMark: 'factory-specific',
		contract: { responsibility: `${name} linked contract`, inputs, outputs, errors: ['INVALID_INPUT'] },
		dependsOn: [],
		designRowsCovered: [`step:${stepId}`, `permission:${action}`],
		judgeRows: [],
		proof: 'call'
	};
}

function makeCallRow(id: string, inputs: string[]): FactoryJudgeRow {
	return {
		id,
		lane: 'call',
		description: 'success row',
		scenario: 'success',
		checkMode: 'contract',
		inputs
	};
}

describe('linked Tracker action shapes (eye8jf regression)', () => {
	it('uses operation-specific SubmitAnswerLinked shape for tracker:write and rejects TRACKER_COMMENT {item,body}/{ok,item}', () => {
		const shape = liveActionShape('tracker:write', 'SubmitAnswerLinked');
		expect(shape).toEqual({
			takes: ['operation', 'id', 'agentId', 'itemId', 'question', 'text', 'option?', 'confirmed?'],
			returns: ['id', 'status', 'outcome']
		});

		const validCall = {
			action: 'tracker:write',
			request: {
				operation: 'SubmitAnswerLinked',
				id: '00000000-0000-4000-8000-000000000001',
				agentId: 'agent-1',
				itemId: 'item-1',
				question: 'Deploy?',
				text: 'Yes',
				confirmed: true
			}
		};
		const validScript = {
			'tracker:write': {
				reply: { id: '00000000-0000-4000-8000-000000000001', status: 'sent', outcome: 'stored' }
			}
		};
		expect(actionShapeReason([validCall], validScript, 'SubmitAnswerLinked')).toBeUndefined();

		// Legacy TRACKER_COMMENT request and reply MUST be rejected for SubmitAnswerLinked.
		expect(
			actionShapeReason(
				[{ action: 'tracker:write', request: { item: 'item-1', body: 'Yes' } }],
				validScript,
				'SubmitAnswerLinked'
			)
		).toMatch(/expected "SubmitAnswerLinked"/);
		expect(
			actionShapeReason(
				[validCall],
				{ 'tracker:write': { reply: { ok: true, item: 'item-1' } } },
				'SubmitAnswerLinked'
			)
		).toMatch(/reply has ok/);

		const promptLine = actionShapeLines(['tracker:write'], 'SubmitAnswerLinked')[0];
		expect(promptLine).toContain('operation, id, agentId, itemId, question, text');
		expect(promptLine).toContain('{ id, status, outcome }');
		expect(promptLine).not.toContain('{ item, body }');

		const part = makePart(
			'SubmitAnswerLinked',
			'submit-answer-linked',
			'tracker:write',
			['id', 'agentId', 'itemId', 'question', 'text'],
			['id', 'status', 'outcome']
		);
		expect(linkedOperationForPart(part)).toBe('SubmitAnswerLinked');
		const derived = deriveRowActionReplies(part, makeCallRow('submit:call', part.contract.inputs), ['tracker:write']);
		expect(derived?.['tracker:write']).toEqual({
			id: '00000000-0000-4000-8000-000000000001',
			status: 'sent',
			outcome: 'stored'
		});
		expect(() =>
			validateDataActionReplies(
				part,
				part.contract.outputs,
				[{ ...makeCallRow('submit:call', part.contract.inputs), actionReplies: { 'tracker:write': { ok: true, item: 'x' } } }],
				['tracker:write']
			)
		).toThrow(/missing declared output keys/);
	});

	it('uses operation-specific ReadAgentsLinked and ReadTaskDetailLinked shapes for tracker:read and rejects generic {item}/{content}', () => {
		const agentsPart = makePart(
			'ReadAgentsLinked',
			'read-agents-linked',
			'tracker:read',
			[],
			['status', 'agents', 'total', 'readAt', 'changedAt']
		);
		const agentsReply = deriveRowActionReplies(agentsPart, makeCallRow('agents:call', []), ['tracker:read']);
		expect(Object.keys(agentsReply?.['tracker:read'] ?? {}).sort()).toEqual([
			'agents',
			'changedAt',
			'readAt',
			'status',
			'total'
		]);
		expect(
			actionShapeReason(
				[{ action: 'tracker:read', request: { operation: 'ReadAgentsLinked' } }],
				{ 'tracker:read': { reply: agentsReply?.['tracker:read'] } },
				'ReadAgentsLinked'
			)
		).toBeUndefined();
		expect(
			actionShapeReason(
				[{ action: 'tracker:read', request: { operation: 'ReadAgentsLinked' } }],
				{ 'tracker:read': { reply: { content: 'sample-content' } } },
				'ReadAgentsLinked'
			)
		).toMatch(/reply has content/);

		const detailPart = makePart(
			'ReadTaskDetailLinked',
			'read-task-detail-linked',
			'tracker:read',
			['itemId'],
			['status', 'task', 'readAt', 'changedAt']
		);
		const detailReply = deriveRowActionReplies(detailPart, makeCallRow('detail:call', ['itemId']), ['tracker:read']);
		expect(Object.keys(detailReply?.['tracker:read'] ?? {}).sort()).toEqual([
			'changedAt',
			'readAt',
			'status',
			'task'
		]);
		expect(
			actionShapeReason(
				[{ action: 'tracker:read', request: { operation: 'ReadTaskDetailLinked', itemId: 'sample-1' } }],
				{ 'tracker:read': { reply: detailReply?.['tracker:read'] } },
				'ReadTaskDetailLinked'
			)
		).toBeUndefined();
		expect(
			actionShapeReason(
				[{ action: 'tracker:read', request: { operation: 'ReadTaskDetailLinked' } }],
				{ 'tracker:read': { reply: detailReply?.['tracker:read'] } },
				'ReadTaskDetailLinked'
			)
		).toMatch(/without itemId/);
	});

	it('supports ReadChiefMessagesLinked (hwv1hp) and SendChiefMessageLinked (c941c3) and HomeTasksBoardRead array columns', () => {
		const chiefReadPart = makePart(
			'ReadChiefMessagesLinked',
			'read-chief-messages-linked',
			'tracker:read',
			[],
			['status', 'messages', 'readAt', 'changedAt']
		);
		const chiefReadReply = deriveRowActionReplies(chiefReadPart, makeCallRow('chief-read:call', []), ['tracker:read']);
		expect(Object.keys(chiefReadReply?.['tracker:read'] ?? {}).sort()).toEqual([
			'changedAt',
			'messages',
			'readAt',
			'status'
		]);
		expect(
			actionShapeReason(
				[{ action: 'tracker:read', request: { operation: 'ReadChiefMessagesLinked' } }],
				{ 'tracker:read': { reply: chiefReadReply?.['tracker:read'] } },
				'ReadChiefMessagesLinked'
			)
		).toBeUndefined();
		expect(
			actionShapeReason(
				[{ action: 'tracker:read', request: { operation: 'ReadChiefMessagesLinked' } }],
				{ 'tracker:read': { reply: { content: 'sample-content' } } },
				'ReadChiefMessagesLinked'
			)
		).toMatch(/reply has content/);

		const chiefSendPart = makePart(
			'SendChiefMessageLinked',
			'send-chief-message-linked',
			'tracker:write',
			['id', 'text'],
			['id', 'status', 'messageId']
		);
		const chiefSendReply = deriveRowActionReplies(chiefSendPart, makeCallRow('chief-send:call', ['id', 'text']), ['tracker:write']);
		expect(chiefSendReply?.['tracker:write']).toEqual({
			id: '00000000-0000-4000-8000-000000000001',
			status: 'sent',
			messageId: 'sample0001-01234567'
		});
		const validChiefSendCall = {
			action: 'tracker:write',
			request: {
				operation: 'SendChiefMessageLinked',
				id: '00000000-0000-4000-8000-000000000001',
				agentId: 'cos',
				itemId: 'cos',
				kind: 'message',
				question: null,
				text: 'Status check'
			}
		};
		expect(
			actionShapeReason([validChiefSendCall], { 'tracker:write': { reply: chiefSendReply?.['tracker:write'] } }, 'SendChiefMessageLinked')
		).toBeUndefined();
		expect(
			actionShapeReason(
				[{ action: 'tracker:write', request: { item: 'cos', body: 'Status check' } }],
				{ 'tracker:write': { reply: chiefSendReply?.['tracker:write'] } },
				'SendChiefMessageLinked'
			)
		).toMatch(/expected "SendChiefMessageLinked"/);

		const boardPart = makePart(
			'ReadTasksBoardLinked',
			'read-tasks-board-linked',
			'tracker:read',
			[],
			['status', 'columns', 'readAt', 'changedAt']
		);
		const boardReply = deriveRowActionReplies(boardPart, makeCallRow('board:call', []), ['tracker:read']);
		expect(Array.isArray(boardReply?.['tracker:read']?.columns)).toBe(true);
	});

	it('preserves default non-linked tracker:read ({item}->{content}) and tracker:write ({item,body}->{ok,item})', () => {
		expect(liveActionShape('tracker:read')).toEqual({ takes: ['item'], returns: ['content'] });
		expect(liveActionShape('tracker:write')).toEqual({ takes: ['item', 'body'], returns: ['ok', 'item'] });
		expect(
			actionShapeReason(
				[{ action: 'tracker:read', request: { item: 'abc123' } }],
				{ 'tracker:read': { reply: { content: 'plain note' } } }
			)
		).toBeUndefined();
		expect(
			actionShapeReason(
				[{ action: 'tracker:write', request: { item: 'abc123', body: 'done' } }],
				{ 'tracker:write': { reply: { ok: true, item: 'abc123' } } }
			)
		).toBeUndefined();
	});
});
