import { existsSync, mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
	actionShapeLines,
	actionShapeReason,
	liveActionShape
} from '../src/commands/development-tooling/factory-command/factoryActionShapes';
import { linkedOperationForPart } from '../src/commands/development-tooling/factory-command/factoryActionShapesCatalog';
import { judgeFactoryStep } from '../src/commands/development-tooling/factory-command/factoryBuildRows';
import { refreshLinkedBuiltFactory } from '../src/commands/development-tooling/factory-command/factoryBuildRefreshLinked';
import { replayJudgeBuiltFactory } from '../src/commands/development-tooling/factory-command/factoryBuildReplayJudge';
import {
	deriveRowActionReplies,
	validateDataActionReplies
} from '../src/commands/development-tooling/factory-command/factoryPlanActionReplies';
import type { FactoryJudgeRow, FactoryPlannedPart } from '../src/commands/development-tooling/factory-command/factoryPlan.types';

const tempDirs: string[] = [];
afterEach(() => {
	while (tempDirs.length) rmSync(tempDirs.pop()!, { recursive: true, force: true });
});

function makePart(
	name: string,
	stepId: string,
	action: 'tracker:read' | 'tracker:write',
	inputs: string[],
	outputs: string[],
	rows?: FactoryJudgeRow[]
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
		judgeRows: rows ?? [],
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

describe('linked Tracker action shapes + actual judge regressions', () => {
	it('matches real producer shapes for all 9 *Linked operations (no fabricated outcome/stored, no changedAt on OpenAsks)', () => {
		// 1. SubmitAnswerLinked -> HomeChatReceipt { id, status, messageId } (NO outcome/stored)
		expect(liveActionShape('tracker:write', 'SubmitAnswerLinked')).toEqual({
			takes: ['operation', 'id', 'agentId', 'itemId', 'question', 'text', 'option?', 'confirmed?'],
			returns: ['id', 'status', 'messageId']
		});
		const submitPart = makePart(
			'SubmitAnswerLinked',
			'submit-answer-linked',
			'tracker:write',
			['id', 'agentId', 'itemId', 'question', 'text'],
			['id', 'status', 'messageId']
		);
		expect(deriveRowActionReplies(submitPart, makeCallRow('s:call', submitPart.contract.inputs), ['tracker:write'])?.['tracker:write']).toEqual({
			id: '00000000-0000-4000-8000-000000000001',
			status: 'sent',
			messageId: 'ab12cd34ef-01234567'
		});
		expect(actionShapeLines(['tracker:write'], 'SubmitAnswerLinked')[0]).toContain('{ id, status, messageId }');

		// 2. ReadOpenAsksLinked -> HomeOpenAsksRead { status, asks, total, readAt } (NO changedAt)
		expect(liveActionShape('tracker:read', 'ReadOpenAsksLinked')).toEqual({
			takes: ['operation'],
			returns: ['status', 'asks', 'total', 'readAt']
		});
		const asksPart = makePart('ReadOpenAsksLinked', 'read-open-asks', 'tracker:read', [], ['status', 'asks', 'total', 'readAt']);
		const asksReply = deriveRowActionReplies(asksPart, makeCallRow('a:call', []), ['tracker:read'])?.['tracker:read'] as Record<string, unknown>;
		expect(Object.keys(asksReply).sort()).toEqual(['asks', 'readAt', 'status', 'total']);
		expect('changedAt' in asksReply).toBe(false);
		expect(
			actionShapeReason(
				[{ action: 'tracker:read', request: { operation: 'ReadOpenAsksLinked' } }],
				{ 'tracker:read': { reply: { ...asksReply, changedAt: '2026-01-01T00:00:00.000Z' } } },
				'ReadOpenAsksLinked'
			)
		).toMatch(/reply has changedAt/);
		const ask0 = (asksReply.asks as Array<Record<string, unknown>>)[0];
		expect(ask0).toMatchObject({ itemId: expect.any(String), agentId: expect.any(String), agentName: expect.any(String), question: expect.any(String), options: expect.any(Array), since: expect.any(String) });

		// 3. ReadTaskDetailLinked -> complete HomeTaskDetail (card.column, card.kind, card.project, card.row.itemId, notes[{at,text}], ask)
		const detailPart = makePart('ReadTaskDetailLinked', 'read-task-detail-linked', 'tracker:read', ['itemId'], ['status', 'task', 'readAt', 'changedAt']);
		const detailReply = deriveRowActionReplies(detailPart, makeCallRow('d:call', ['itemId']), ['tracker:read'])?.['tracker:read'] as Record<string, unknown>;
		expect(detailReply.task).toMatchObject({
			card: { column: 'todo', kind: 'task', project: expect.any(String), row: { key: expect.any(String), itemId: expect.any(String), updatedAt: expect.any(String) } },
			notes: [{ at: expect.any(String), text: expect.any(String) }],
			ask: null
		});

		// 4. ReadTasksBoardLinked -> HomeTasksColumn[] array
		const boardPart = makePart('ReadTasksBoardLinked', 'read-tasks-board-linked', 'tracker:read', [], ['status', 'columns', 'readAt', 'changedAt']);
		const boardReply = deriveRowActionReplies(boardPart, makeCallRow('b:call', []), ['tracker:read'])?.['tracker:read'] as Record<string, unknown>;
		expect(boardReply.columns).toEqual([{ column: 'needs-you', cards: [], offset: 0, total: 0 }]);

		// 5. ReadPlansLinked -> complete HomePlan[]
		const plansPart = makePart('ReadPlansLinked', 'read-plans-linked', 'tracker:read', [], ['status', 'plans', 'total', 'readAt', 'changedAt']);
		const plansReply = deriveRowActionReplies(plansPart, makeCallRow('p:call', []), ['tracker:read'])?.['tracker:read'] as Record<string, unknown>;
		expect((plansReply.plans as Array<Record<string, unknown>>)[0]).toMatchObject({
			id: expect.any(String), title: expect.any(String), project: expect.any(String), state: 'draft', updatedAt: expect.any(String), total: 1, done: 0, steps: expect.any(Array)
		});

		// 6. ReadRemindersLinked -> complete HomeReminder[]
		const remPart = makePart('ReadRemindersLinked', 'read-reminders-linked', 'tracker:read', [], ['status', 'reminders', 'total', 'readAt', 'changedAt']);
		const remReply = deriveRowActionReplies(remPart, makeCallRow('r:call', []), ['tracker:read'])?.['tracker:read'] as Record<string, unknown>;
		expect((remReply.reminders as Array<Record<string, unknown>>)[0]).toMatchObject({
			itemId: expect.any(String), title: expect.any(String), at: expect.any(String), repeats: null, updatedAt: expect.any(String)
		});

		// 7-9. ReadAgentsLinked, ReadChiefMessagesLinked, SendChiefMessageLinked
		const agentsPart = makePart('ReadAgentsLinked', 'read-agents-linked', 'tracker:read', [], ['status', 'agents', 'total', 'readAt', 'changedAt']);
		expect(Object.keys(deriveRowActionReplies(agentsPart, makeCallRow('ag:call', []), ['tracker:read'])?.['tracker:read'] ?? {}).sort()).toEqual(['agents', 'changedAt', 'readAt', 'status', 'total']);
		const chiefReadPart = makePart('ReadChiefMessagesLinked', 'read-chief-messages-linked', 'tracker:read', [], ['status', 'messages', 'readAt', 'changedAt']);
		expect(Object.keys(deriveRowActionReplies(chiefReadPart, makeCallRow('cr:call', []), ['tracker:read'])?.['tracker:read'] ?? {}).sort()).toEqual(['changedAt', 'messages', 'readAt', 'status']);
		const chiefSendPart = makePart('SendChiefMessageLinked', 'send-chief-message-linked', 'tracker:write', ['id', 'text'], ['id', 'status', 'messageId']);
		expect(deriveRowActionReplies(chiefSendPart, makeCallRow('cs:call', ['id', 'text']), ['tracker:write'])?.['tracker:write']).toEqual({
			id: '00000000-0000-4000-8000-000000000001',
			status: 'sent',
			messageId: 'ab12cd34ef-01234567'
		});
		expect(linkedOperationForPart(chiefSendPart)).toBe('SendChiefMessageLinked');
		expect(linkedOperationForPart({ name: 'ReadOpenAsks', stepId: 'read-open-asks' })).toBe('ReadOpenAsksLinked');
		expect(detailReply.task).toMatchObject({ card: { row: { itemId: 'ab12cd' } } });
		expect(() =>
			validateDataActionReplies(
				submitPart,
				submitPart.contract.outputs,
				[{ ...makeCallRow('s:call', submitPart.contract.inputs), actionReplies: { 'tracker:write': { ok: true, item: 'x' } } }],
				['tracker:write']
			)
		).toThrow(/missing declared output keys/);
	});

	it('rejects wrong opposite-family action even with valid generic payload, and rejects missing calls', () => {
		// SubmitAnswerLinked calling tracker:read with generic { item } MUST fail!
		expect(
			actionShapeReason(
				[{ action: 'tracker:read', request: { item: 'item-1' } }],
				{ 'tracker:read': { reply: { content: 'ok' } } },
				'SubmitAnswerLinked'
			)
		).toMatch(/Called tracker:read for linked operation "SubmitAnswerLinked", expected "tracker:write"/);

		// ReadAgentsLinked calling tracker:write with generic { item, body } MUST fail!
		expect(
			actionShapeReason(
				[{ action: 'tracker:write', request: { item: 'item-1', body: 'hi' } }],
				{ 'tracker:write': { reply: { ok: true, item: 'item-1' } } },
				'ReadAgentsLinked'
			)
		).toMatch(/Called tracker:write for linked operation "ReadAgentsLinked", expected "tracker:read"/);

		// Missing call (0 outside actions) on a known linked op MUST fail!
		expect(actionShapeReason([], {}, 'SubmitAnswerLinked')).toMatch(/Expected tracker:write call for linked operation "SubmitAnswerLinked"/);
		expect(actionShapeReason([], {}, 'ReadAgentsLinked')).toMatch(/Expected tracker:read call for linked operation "ReadAgentsLinked"/);

		// Multiple calls (>1) on a known linked op MUST fail!
		expect(
			actionShapeReason(
				[
					{ action: 'tracker:read', request: { operation: 'ReadAgentsLinked' } },
					{ action: 'tracker:read', request: { operation: 'ReadAgentsLinked' } }
				],
				{},
				'ReadAgentsLinked'
			)
		).toMatch(/Expected at most 1 tracker:read call.*got 2/);
	});

	it('runs real judgeFactoryStep and rejects generic {item,body}/{ok,item}, {item}/{content}, wrong action, and missing calls', async () => {
		const submitRow = makeCallRow('submit-answer-linked:call', ['id', 'agentId', 'itemId', 'question', 'text']);
		const submitPart = makePart(
			'SubmitAnswerLinked',
			'submit-answer-linked',
			'tracker:write',
			['id', 'agentId', 'itemId', 'question', 'text'],
			['id', 'status', 'messageId'],
			[submitRow]
		);
		const validSample = {
			'submit-answer-linked:call': {
				id: '00000000-0000-4000-8000-000000000001',
				agentId: 'agent-1',
				itemId: 'item-1',
				question: 'Deploy?',
				text: 'Yes',
				$actions: {
					'tracker:write': {
						reply: { id: '00000000-0000-4000-8000-000000000001', status: 'sent', messageId: 'sample0001-01234567' }
					}
				}
			}
		};

		// 1. Legacy TRACKER_COMMENT { item, body } -> FAILS judge
		const legacyWriteCode = `export async function executeSubmitAnswerLinked(input, deps) {
			await deps.tracker('write', { item: input.itemId, body: input.text });
			return { id: input.id, status: 'sent', messageId: 'sample0001-01234567' };
		}`;
		const legacyWriteRes = await judgeFactoryStep(submitPart, legacyWriteCode, {
			samples: validSample,
			outsideActions: ['tracker:write']
		});
		expect(legacyWriteRes.verdicts[0].passed).toBe(false);
		expect(legacyWriteRes.verdicts[0].reason).toMatch(/expected "SubmitAnswerLinked"/);

		// 2. Missing call -> FAILS judge
		const noCallCode = `export async function executeSubmitAnswerLinked(input) {
			return { id: input.id, status: 'sent', messageId: 'sample0001-01234567' };
		}`;
		const noCallRes = await judgeFactoryStep(submitPart, noCallCode, {
			samples: validSample,
			outsideActions: ['tracker:write']
		});
		expect(noCallRes.verdicts[0].passed).toBe(false);
		expect(noCallRes.verdicts[0].reason).toMatch(/no outside action was called/);

		// 3. Exact linked call -> PASSES judge
		const goodWriteCode = `export async function executeSubmitAnswerLinked(input, deps) {
			return await deps.tracker('write', {
				operation: 'SubmitAnswerLinked',
				id: input.id,
				agentId: input.agentId,
				itemId: input.itemId,
				question: input.question,
				text: input.text
			});
		}`;
		const goodWriteRes = await judgeFactoryStep(submitPart, goodWriteCode, {
			samples: validSample,
			outsideActions: ['tracker:write']
		});
		expect(goodWriteRes.verdicts[0].passed).toBe(true);

		// 4. ReadAgentsLinked with generic { item } / { content } -> FAILS judge
		const agentsRow = makeCallRow('read-agents-linked:call', []);
		const agentsPart = makePart(
			'ReadAgentsLinked',
			'read-agents-linked',
			'tracker:read',
			[],
			['status', 'agents', 'total', 'readAt', 'changedAt'],
			[agentsRow]
		);
		const genericReadCode = `export async function executeReadAgentsLinked(_input, deps) {
			await deps.tracker('read', { item: 'all' });
			return { status: 'ready', agents: [], total: 0, readAt: '2026-01-01T00:00:00.000Z', changedAt: '2026-01-01T00:00:00.000Z' };
		}`;
		const genericReadRes = await judgeFactoryStep(agentsPart, genericReadCode, {
			samples: { 'read-agents-linked:call': { $actions: { 'tracker:read': { reply: { content: '[]' } } } } },
			outsideActions: ['tracker:read']
		});
		expect(genericReadRes.verdicts[0].passed).toBe(false);
		expect(genericReadRes.verdicts[0].reason).toMatch(/expected "ReadAgentsLinked"/);

		// 5. Command-only replayJudgeBuiltFactory runs on disk with 0 model calls
		const dir = mkdtempSync(join(tmpdir(), 'replay-judge-'));
		tempDirs.push(dir);
		mkdirSync(join(dir, 'steps/submit-answer-linked'), { recursive: true });
		writeFileSync(join(dir, 'plan.json'), JSON.stringify({ name: 'SubmitAnswerLinked', parts: [submitPart] }));
		writeFileSync(join(dir, 'factory.json'), JSON.stringify({ steps: [{ id: 'submit-answer-linked', outsideActions: ['tracker:write'] }] }));
		writeFileSync(join(dir, 'steps/submit-answer-linked/submit-answer-linked.ts'), goodWriteCode);
		writeFileSync(join(dir, 'steps/submit-answer-linked/samples.json'), JSON.stringify(validSample));
		const replay = await replayJudgeBuiltFactory('SubmitAnswerLinked', {
			root: dir,
			outDir: dir,
			planPath: join(dir, 'plan.json'),
			designPath: join(dir, 'factory.json')
		});
		expect(replay.passed).toBe(true);
		expect(replay.parts[0].verdicts[0].passed).toBe(true);
	});

	it('refreshLinkedBuiltFactory re-plans canonical projected replies into distinct dir (original RED, repaired GREEN, requiresApproval, 0 model calls)', async () => {
		const root = mkdtempSync(join(tmpdir(), 'refresh-linked-'));
		tempDirs.push(root);
		const fromDir = join(root, 'orig-build');
		const outOrig = join(root, 'refreshed-orig');
		const outFixed = join(root, 'refreshed-fixed');
		const oldPlanPath = join(root, 'old-plan.json');
		const designPath = join(root, 'factory.json');

		const customUuid = '11111111-1111-4111-8111-111111111111';
		const submitRow: FactoryJudgeRow = {
			...makeCallRow('submit-answer-linked:call', ['id', 'agentId', 'itemId', 'question', 'text']),
			actionReplies: { 'tracker:write': { ok: true, item: 'stale-old-generic' } }
		};
		const submitPart = makePart(
			'SubmitAnswerLinked',
			'submit-answer-linked',
			'tracker:write',
			['id', 'agentId', 'itemId', 'question', 'text'],
			['id', 'status', 'messageId'],
			[submitRow]
		);
		mkdirSync(join(fromDir, 'steps/submit-answer-linked'), { recursive: true });
		writeFileSync(oldPlanPath, JSON.stringify({ name: 'SubmitAnswerLinked', parts: [submitPart], coverage: { complete: true, requiredRows: ['step:submit-answer-linked'], coveredRows: ['step:submit-answer-linked'], uncoveredRows: [] } }));
		writeFileSync(designPath, JSON.stringify({ steps: [{ id: 'submit-answer-linked', inputs: ['id', 'agentId', 'itemId', 'question', 'text'], outputs: ['id', 'status', 'messageId'], outsideActions: ['tracker:write'] }] }));
		writeFileSync(join(fromDir, 'receipt.json'), JSON.stringify({ status: 'passed', original: true }));
		writeFileSync(
			join(fromDir, 'steps/submit-answer-linked/samples.json'),
			JSON.stringify({
				'submit-answer-linked:call': {
					id: customUuid,
					agentId: 'agent-1',
					itemId: 'item-1',
					question: 'Ship?',
					text: 'Yes',
					confirmed: true,
					$actions: { 'tracker:write': { reply: { ok: true, item: 'stale-old-generic' } } }
				}
			})
		);

		// Refuses overwriting --from in place.
		await expect(
			refreshLinkedBuiltFactory('SubmitAnswerLinked', {
				root,
				fromDir,
				outDir: fromDir,
				planPath: oldPlanPath,
				designPath
			})
		).rejects.toThrow(/must be a distinct new path/);

		// 1. Original Ember step calling generic { item, body } -> RED under refreshed canonical judge!
		const staleStep = `export async function executeSubmitAnswerLinked(input, deps) {
			const res = await deps.tracker('write', { item: input.itemId, body: input.text });
			return { id: input.id, status: res.ok ? 'sent' : 'refused', messageId: 'sample0001-01234567' };
		}`;
		writeFileSync(join(fromDir, 'steps/submit-answer-linked/submit-answer-linked.ts'), staleStep);
		const redResult = await refreshLinkedBuiltFactory('SubmitAnswerLinked', {
			root,
			fromDir,
			outDir: outOrig,
			planPath: oldPlanPath,
			designPath
		});
		expect(redResult.requiresApproval).toBe(true);
		expect(existsSync(join(outOrig, 'approved.json'))).toBe(false);
		expect(redResult.replay.passed).toBe(false);
		expect(redResult.replay.parts[0].verdicts[0].reason).toMatch(/expected "SubmitAnswerLinked"/);
		// Original receipt & samples preserved untouched!
		expect(JSON.parse(readFileSync(join(fromDir, 'receipt.json'), 'utf8')).original).toBe(true);
		expect(JSON.parse(readFileSync(join(outOrig, 'steps/submit-answer-linked/samples.json'), 'utf8'))['submit-answer-linked:call'].$actions['tracker:write'].reply.id).toBe(customUuid);

		// 2. Repaired canonical step -> GREEN under refreshed canonical judge!
		const repairedStep = `export async function executeSubmitAnswerLinked(input, deps) {
			const req = { operation: 'SubmitAnswerLinked', id: input.id, agentId: input.agentId, itemId: input.itemId, question: input.question, text: input.text };
			if (input.confirmed === true) req.confirmed = true;
			return await deps.tracker('write', req);
		}`;
		writeFileSync(join(fromDir, 'steps/submit-answer-linked/submit-answer-linked.ts'), repairedStep);
		const greenResult = await refreshLinkedBuiltFactory('SubmitAnswerLinked', {
			root,
			fromDir,
			outDir: outFixed,
			planPath: oldPlanPath,
			designPath
		});
		expect(greenResult.requiresApproval).toBe(true);
		expect(greenResult.replay.passed).toBe(true);

		// 3. ReadTasksBoardLinked exact input projection: {} -> all 5 columns; { column: 'blocked', offset: 10 } -> 1 column
		const boardFrom = join(root, 'board-from');
		const boardOut = join(root, 'board-out');
		const boardPlan = join(root, 'board-plan.json');
		const boardDesign = join(root, 'board-design.json');
		const boardPart = makePart(
			'ReadTasksBoardLinked',
			'read-tasks-board-linked',
			'tracker:read',
			[],
			['status', 'columns', 'readAt', 'changedAt'],
			[makeCallRow('board:all', []), makeCallRow('board:page', ['column', 'offset', 'limit'])]
		);
		mkdirSync(join(boardFrom, 'steps/read-tasks-board-linked'), { recursive: true });
		writeFileSync(boardPlan, JSON.stringify({ name: 'ReadTasksBoardLinked', parts: [boardPart] }));
		writeFileSync(boardDesign, JSON.stringify({ steps: [{ id: 'read-tasks-board-linked', inputs: [], outputs: ['status', 'columns', 'readAt', 'changedAt'], outsideActions: ['tracker:read'] }] }));
		writeFileSync(
			join(boardFrom, 'steps/read-tasks-board-linked/samples.json'),
			JSON.stringify({ 'board:all': {}, 'board:page': { column: 'blocked', offset: 10, limit: 20 } })
		);
		writeFileSync(
			join(boardFrom, 'steps/read-tasks-board-linked/read-tasks-board-linked.ts'),
			`export async function executeReadTasksBoardLinked(input, deps) {
				const req = { operation: 'ReadTasksBoardLinked', ...(input.column ? { column: input.column, offset: input.offset, limit: input.limit } : {}) };
				return await deps.tracker('read', req);
			}`
		);
		const boardRes = await refreshLinkedBuiltFactory('ReadTasksBoardLinked', {
			root,
			fromDir: boardFrom,
			outDir: boardOut,
			planPath: boardPlan,
			designPath: boardDesign
		});
		expect(boardRes.replay.passed).toBe(true);
		const refreshedBoardSamples = JSON.parse(readFileSync(join(boardOut, 'steps/read-tasks-board-linked/samples.json'), 'utf8'));
		expect(refreshedBoardSamples['board:all'].$actions['tracker:read'].reply.columns.map((c: { column: string }) => c.column)).toEqual([
			'needs-you', 'blocked', 'progress', 'todo', 'done'
		]);
		expect(refreshedBoardSamples['board:page'].$actions['tracker:read'].reply.columns).toEqual([
			{ column: 'blocked', cards: [], offset: 10, total: 0 }
		]);
	});

	it('preserves scripted transport failures (hwv1hp Chief read original RED, fixed GREEN), keeps coverage+original sha, and fails closed on design mismatch', async () => {
		const root = mkdtempSync(join(tmpdir(), 'refresh-chief-'));
		tempDirs.push(root);
		const fromDir = join(root, 'chief-from');
		const planPath = join(root, 'chief-plan.json');
		const designPath = join(root, 'chief-design.json');
		const chiefPart: FactoryPlannedPart = {
			...makePart(
				'ReadChiefMessagesLinked',
				'read-chief-messages-linked',
				'tracker:read',
				[],
				['status', 'messages', 'readAt', 'changedAt'],
				[
					makeCallRow('chief:call', []),
					{
						id: 'chief:failure-transport',
						lane: 'failure',
						description: 'Refuses when Mac is unreachable (MAC_UNREACHABLE)',
						scenario: 'failure',
						checkMode: 'contract',
						inputs: []
					},
					{
						id: 'chief:failure-invalid-input',
						lane: 'failure',
						description: 'Rejects unexpected keys with INVALID_INPUT before tracker:read',
						scenario: 'failure',
						checkMode: 'contract',
						inputs: []
					}
				]
			),
			contract: {
				responsibility: 'Chief messages linked read',
				inputs: [],
				outputs: ['status', 'messages', 'readAt', 'changedAt'],
				errors: ['INVALID_INPUT', 'UNAUTHENTICATED', 'MAC_UNREACHABLE']
			}
		};
		const coverage = { complete: true, requiredRows: ['step:read-chief-messages-linked'], coveredRows: ['step:read-chief-messages-linked'], uncoveredRows: [] };
		mkdirSync(join(fromDir, 'steps/read-chief-messages-linked'), { recursive: true });
		writeFileSync(planPath, JSON.stringify({ name: 'ReadChiefMessagesLinked', parts: [chiefPart], coverage }));
		writeFileSync(designPath, JSON.stringify({ steps: [{ id: 'read-chief-messages-linked', inputs: [], outputs: ['status', 'messages', 'readAt', 'changedAt'], outsideActions: ['tracker:read'] }] }));
		writeFileSync(join(fromDir, 'receipt.json'), JSON.stringify({ status: 'passed', runId: 'orig-chief' }));
		writeFileSync(
			join(fromDir, 'steps/read-chief-messages-linked/samples.json'),
			JSON.stringify({
				'chief:call': { $actions: { 'tracker:read': { reply: { content: 'stale' } } } },
				'chief:failure-transport': { $actions: { 'tracker:read': { error: 'MAC_UNREACHABLE' } } }
			})
		);

		// 1. Original Chief read calling generic { item } -> RED
		writeFileSync(
			join(fromDir, 'steps/read-chief-messages-linked/read-chief-messages-linked.ts'),
			`export async function executeReadChiefMessagesLinked(input, deps) {
				if (Object.keys(input ?? {}).length > 0) throw Object.assign(new Error('bad'), { code: 'INVALID_INPUT' });
				await deps.tracker('read', { item: 'cos' });
				return { status: 'ready', messages: [], readAt: '2026-01-01T00:00:00.000Z', changedAt: '2026-01-01T00:00:00.000Z' };
			}`
		);
		const origRes = await refreshLinkedBuiltFactory('ReadChiefMessagesLinked', {
			root,
			fromDir,
			outDir: join(root, 'chief-out-orig'),
			planPath,
			designPath
		});
		expect(origRes.replay.passed).toBe(false);
		expect(origRes.originalPlanSha256).toMatch(/^[a-f0-9]{64}$/);
		expect(origRes.originalReceiptSha256).toMatch(/^[a-f0-9]{64}$/);

		// Verify transport failure sample kept valid {} input + $actions error (NOT converted to INVALID_INPUT)!
		const refreshedSamples = JSON.parse(readFileSync(join(root, 'chief-out-orig/steps/read-chief-messages-linked/samples.json'), 'utf8'));
		expect(refreshedSamples['chief:failure-transport']).toEqual({
			$actions: { 'tracker:read': { error: 'MAC_UNREACHABLE' } }
		});
		expect(refreshedSamples['chief:failure-invalid-input']).toEqual({ unexpected: true });
		expect(JSON.parse(readFileSync(origRes.planPath, 'utf8')).coverage).toEqual(coverage);

		// 2. Fixed Chief read -> GREEN on call + transport failure + invalid input!
		writeFileSync(
			join(fromDir, 'steps/read-chief-messages-linked/read-chief-messages-linked.ts'),
			`export async function executeReadChiefMessagesLinked(input, deps) {
				if (Object.keys(input ?? {}).length > 0) throw Object.assign(new Error('bad'), { code: 'INVALID_INPUT' });
				return await deps.tracker('read', { operation: 'ReadChiefMessagesLinked' });
			}`
		);
		const fixedRes = await refreshLinkedBuiltFactory('ReadChiefMessagesLinked', {
			root,
			fromDir,
			outDir: join(root, 'chief-out-fixed'),
			planPath,
			designPath
		});
		expect(fixedRes.replay.passed).toBe(true);
		expect(fixedRes.replay.parts[0].verdicts.every((v) => v.passed)).toBe(true);

		// 3. Design mismatch fails closed!
		const badDesign = join(root, 'bad-design.json');
		writeFileSync(badDesign, JSON.stringify({ steps: [{ id: 'read-chief-messages-linked', inputs: [], outputs: ['status', 'total'], outsideActions: ['tracker:read'] }] }));
		await expect(
			refreshLinkedBuiltFactory('ReadChiefMessagesLinked', {
				root,
				fromDir,
				outDir: join(root, 'chief-out-bad'),
				planPath,
				designPath: badDesign
			})
		).rejects.toThrow(/Design mismatch/);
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
