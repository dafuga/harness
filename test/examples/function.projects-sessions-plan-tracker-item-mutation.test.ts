import { test } from 'vitest';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';
import { planTrackerItemMutation } from '../../src/utils/projects-sessions/planTrackerItemMutation';

const UNIT_ID = 'function.projects-sessions-plan-tracker-item-mutation';
const SYMBOL = 'planTrackerItemMutation';
const NOW = Date.parse('2026-07-01T23:30:00.000Z');
const ctx = { node: 'fixture-node', now: NOW, launchNonce: 'n', candidates: [] };

const fixtureItem = {
	id: 'item-fixture',
	title: 'Review runner queue',
	status: 'open',
	needs_daniel: 0,
	resolved: 0
};

function errorOf(run: () => unknown): { message: string; status: unknown } {
	try {
		run();
	} catch (caught) {
		const error = caught as Error & { status?: unknown };
		return { message: error.message, status: error.status };
	}
	throw new Error('expected the call to throw');
}

function record(
	state: string,
	cases: Array<{ name: string; input: unknown; output?: unknown; error?: unknown }>
) {
	recordExampleCases(
		{
			unitId: UNIT_ID,
			symbol: SYMBOL,
			state,
			evidence: 'examples-cases',
			file: `${state}.json`
		},
		cases as never
	);
}

test('add fills defaults and trims the title', () => {
	const request = { action: 'add' as const, itemId: 'item-1', body: { title: ' Fix queue ' } };
	const output = planTrackerItemMutation(request as never, ctx);
	const expected = {
		itemId: 'item-1',
		fields: {
			kind: 'task',
			status: 'open',
			needs_daniel: 0,
			resolved: 0,
			deleted: 0,
			created_at: '2026-07-01T23:30:00.000Z',
			created_by: 'fixture-node',
			title: 'Fix queue'
		}
	};
	expect(output).toStrictEqual(expected);
	record('add-fills-defaults', [
		{ name: 'add with padded title', input: request, output: expected }
	]);
});

test('add without a title is a 400 error', () => {
	const request = { action: 'add' as const, itemId: 'item-1', body: {} };
	const error = errorOf(() => planTrackerItemMutation(request as never, ctx));
	expect(error.message).toBe('title is required');
	expect(error.status).toBe(400);
	record('add-requires-title', [
		{ name: 'add without title', input: request, error: 'title is required' }
	]);
});

test('a transition returns the item id, fields and the caller receipt', () => {
	const receipt = { key: 'r' };
	const request = { action: 'start' as const, item: fixtureItem, receipt };
	const output = planTrackerItemMutation(request as never, ctx);
	const expected = {
		itemId: 'item-fixture',
		fields: { status: 'in_progress' },
		receipt: { key: 'r' }
	};
	expect(output).toStrictEqual(expected);
	record('transition-keeps-receipt', [
		{ name: 'start with receipt', input: request, output: expected }
	]);
});

test('blocking stores a trimmed reason and a note, and an empty update is refused', () => {
	const blockRequest = {
		action: 'block' as const,
		item: fixtureItem,
		body: { reason: ' waiting ' }
	};
	const blocked = planTrackerItemMutation(blockRequest as never, ctx).fields;
	expect(blocked).toEqual({
		status: 'blocked',
		blocked_reason: 'waiting',
		'note+': 'blocked: waiting'
	});
	const emptyRequest = { action: 'update' as const, item: fixtureItem, body: {} };
	const error = errorOf(() => planTrackerItemMutation(emptyRequest as never, ctx));
	expect(error.message).toBe('nothing to update');
	expect(error.status).toBe(400);
	record('block-appends-note', [
		{ name: 'block with padded reason', input: blockRequest, output: blocked },
		{ name: 'empty update', input: emptyRequest, error: 'nothing to update' }
	]);
});

test('finishing an item clears its reminder time', () => {
	const item = { ...fixtureItem, title: 'T', remind_at: '2026-07-02T00:00:00.000Z' };
	const request = { action: 'done' as const, item, body: { note: 'shipped' } };
	const fields = planTrackerItemMutation(request as never, ctx).fields;
	expect(fields).toEqual({ status: 'done', remind_at: null, 'note+': 'shipped' });
	record('done-clears-reminder', [{ name: 'done with reminder', input: request, output: fields }]);
});

test('an item with an open next step cannot be ignored, except through move-on', () => {
	const item = {
		...fixtureItem,
		title: 'T',
		needs_daniel: 1,
		next_step: 'Pick one'
	};
	const ignoreRequest = { action: 'ignore' as const, item, body: { reason: 'x' } };
	const error = errorOf(() => planTrackerItemMutation(ignoreRequest as never, ctx));
	expect(error.message).toBe('Daniel can close the next step with tracker move-on');
	expect(error.status).toBe(409);
	const moveRequest = { action: 'move-on' as const, item };
	const fields = planTrackerItemMutation(moveRequest as never, ctx).fields;
	expect(fields).toMatchObject({
		status: 'done',
		needs_daniel: 0,
		resolved: 1,
		next_step: null,
		parked_until: null,
		'note+': 'Daniel moved on from this topic'
	});
	record('open-next-step-guard', [
		{ name: 'ignore with open next step', input: ignoreRequest, error: error.message },
		{ name: 'move-on closes the next step', input: moveRequest, output: fields }
	]);
});

test('a recurring item cannot gain a next step', () => {
	const item = { ...fixtureItem, title: 'T', every: '0 9 * * *' };
	const request = { action: 'update' as const, item, body: { next_step: 'Decide' } };
	const error = errorOf(() => planTrackerItemMutation(request as never, ctx));
	expect(error.message).toBe('recurring items cannot have a next step');
	expect(error.status).toBe(400);
	record('recurring-no-next-step', [
		{ name: 'next step on recurring item', input: request, error: error.message }
	]);
});
