import { test } from 'vitest';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';
import { planTrackerItemMutation } from '../../src/utils/projects-sessions/planTrackerItemMutation';
import type {
	TrackerItemMutationContext,
	TrackerItemSnapshot
} from '../../src/utils/projects-sessions/planTrackerItemMutation.types';

const unit = {
	unitId: 'function.projects-sessions-plan-tracker-item-mutation',
	symbol: 'planTrackerItemMutation',
	evidence: 'examples-cases'
};

const ctx: TrackerItemMutationContext = {
	node: 'fixture-node',
	now: Date.parse('2026-07-01T23:30:00.000Z'),
	launchNonce: 'n',
	candidates: []
};

const openItem: TrackerItemSnapshot = {
	id: 'item-fixture',
	title: 'Review runner queue',
	status: 'open',
	needs_daniel: 0,
	resolved: 0
};

/** Runs a mutation that must throw and returns the thrown Error with its status property. */
function thrownBy(run: () => unknown): Error & { status?: number } {
	try {
		run();
	} catch (caught) {
		return caught as Error & { status?: number };
	}
	throw new Error('expected the mutation to throw');
}

test('add-fills-defaults', () => {
	const request = { action: 'add' as const, itemId: 'item-1', body: { title: ' Fix queue ' } };
	const output = planTrackerItemMutation(request, ctx);
	expect(output).toStrictEqual({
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
	});
	expect(output).not.toHaveProperty('receipt');
	recordExampleCases({ ...unit, state: 'add-fills-defaults', file: 'add-fills-defaults.json' }, [
		{ name: 'add trims the title and fills defaults', input: { request, ctx }, output }
	]);
});

test('add-requires-title', () => {
	const request = { action: 'add' as const, itemId: 'item-1', body: {} };
	const error = thrownBy(() => planTrackerItemMutation(request, ctx));
	expect(error).toBeInstanceOf(Error);
	expect(error.message).toBe('title is required');
	expect(error.status).toBe(400);
	recordExampleCases({ ...unit, state: 'add-requires-title', file: 'add-requires-title.json' }, [
		{ name: 'add without a title is refused', input: { request, ctx }, error: error.message }
	]);
});

test('transition-keeps-receipt', () => {
	const receipt = { key: 'r' };
	const request = { action: 'start' as const, item: openItem, receipt };
	const output = planTrackerItemMutation(request, ctx);
	expect(output).toStrictEqual({
		itemId: 'item-fixture',
		fields: { status: 'in_progress' },
		receipt: { key: 'r' }
	});
	recordExampleCases(
		{ ...unit, state: 'transition-keeps-receipt', file: 'transition-keeps-receipt.json' },
		[{ name: 'start returns the item, fields and receipt', input: { request, ctx }, output }]
	);
});

test('block-appends-note', () => {
	const blockRequest = {
		action: 'block' as const,
		item: openItem,
		body: { reason: ' waiting ' }
	};
	const blocked = planTrackerItemMutation(blockRequest, ctx);
	expect(blocked.fields).toEqual({
		status: 'blocked',
		blocked_reason: 'waiting',
		'note+': 'blocked: waiting'
	});
	const emptyRequest = { action: 'update' as const, item: openItem, body: {} };
	const error = thrownBy(() => planTrackerItemMutation(emptyRequest, ctx));
	expect(error.message).toBe('nothing to update');
	expect(error.status).toBe(400);
	recordExampleCases({ ...unit, state: 'block-appends-note', file: 'block-appends-note.json' }, [
		{ name: 'block trims the reason and appends a note', input: blockRequest, output: blocked },
		{ name: 'empty update is refused', input: emptyRequest, error: error.message }
	]);
});

test('done-clears-reminder', () => {
	const item: TrackerItemSnapshot = {
		...openItem,
		title: 'T',
		remind_at: '2026-07-02T00:00:00.000Z'
	};
	const request = { action: 'done' as const, item, body: { note: 'shipped' } };
	const output = planTrackerItemMutation(request, ctx);
	expect(output.fields).toEqual({ status: 'done', remind_at: null, 'note+': 'shipped' });
	recordExampleCases(
		{ ...unit, state: 'done-clears-reminder', file: 'done-clears-reminder.json' },
		[{ name: 'done clears the reminder time', input: request, output }]
	);
});

test('open-next-step-guard', () => {
	const item: TrackerItemSnapshot = {
		...openItem,
		title: 'T',
		needs_daniel: 1,
		next_step: 'Pick one'
	};
	const ignoreRequest = { action: 'ignore' as const, item, body: { reason: 'x' } };
	const error = thrownBy(() => planTrackerItemMutation(ignoreRequest, ctx));
	expect(error.message).toBe('Daniel can close the next step with tracker move-on');
	expect(error.status).toBe(409);
	const moveRequest = { action: 'move-on' as const, item };
	const output = planTrackerItemMutation(moveRequest, ctx);
	expect(output.fields).toMatchObject({
		status: 'done',
		needs_daniel: 0,
		resolved: 1,
		next_step: null,
		parked_until: null,
		'note+': 'Daniel moved on from this topic'
	});
	recordExampleCases(
		{ ...unit, state: 'open-next-step-guard', file: 'open-next-step-guard.json' },
		[
			{
				name: 'ignore is refused while a next step is open',
				input: ignoreRequest,
				error: error.message
			},
			{ name: 'move-on closes the next step', input: moveRequest, output }
		]
	);
});

test('recurring-no-next-step', () => {
	const item: TrackerItemSnapshot = { ...openItem, title: 'T', every: '0 9 * * *' };
	const request = { action: 'update' as const, item, body: { next_step: 'Decide' } };
	const error = thrownBy(() => planTrackerItemMutation(request, ctx));
	expect(error.message).toBe('recurring items cannot have a next step');
	expect(error.status).toBe(400);
	recordExampleCases(
		{ ...unit, state: 'recurring-no-next-step', file: 'recurring-no-next-step.json' },
		[{ name: 'recurring item refuses a next step', input: request, error: error.message }]
	);
});
