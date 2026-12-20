import { test } from 'vitest';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';
import { planTrackerItemMutation } from '../../src/utils/projects-sessions/planTrackerItemMutation';

const context = { node: 'mac', now: Date.parse('2026-11-29T12:00:00.000Z'), candidates: [] };

function errorOutput(run: () => unknown) {
	try {
		run();
	} catch (error) {
		if (!(error instanceof Error)) throw error;
		const status = 'status' in error ? error.status : undefined;
		return {
			name: error.name,
			message: error.message,
			...(status === undefined ? {} : { status })
		};
	}
	throw new Error('expected mutation to throw');
}

test('Plans a new task with defaults and the clock reading', () => {
	const input = {
		request: {
			action: 'add' as const,
			itemId: 'abc123',
			body: { title: 'Write docs', agent: 'harness' }
		},
		context
	};
	const plan = planTrackerItemMutation(input.request, input.context);
	expect(plan.itemId).toBe('abc123');
	expect(plan).not.toHaveProperty('receipt');
	expect(plan.fields).toMatchObject({
		kind: 'task',
		status: 'open',
		needs_daniel: 0,
		resolved: 0,
		deleted: 0,
		created_at: '2026-11-29T12:00:00.000Z',
		created_by: 'mac',
		title: 'Write docs',
		agent: 'harness'
	});
	recordExampleCases(
		{
			unitId: 'function.projects-sessions-plan-tracker-item-mutation',
			symbol: 'planTrackerItemMutation',
			state: 'plans-a-new-task-with-defaults-and-the-clock-reading',
			evidence: 'examples-cases',
			file: 'plans-a-new-task-with-defaults-and-the-clock-reading.json'
		},
		[{ name: 'new task receives defaults and supplied clock', input, output: plan }]
	);
});

test('Appends a note and carries the receipt', () => {
	const item = { id: 'item01', title: 'Fix login', status: 'open' };
	const request = {
		action: 'note' as const,
		item,
		body: { text: 'checked logs' },
		receipt: { op: 1 }
	};
	const plan = planTrackerItemMutation(request, context);
	expect(plan).toEqual({
		itemId: 'item01',
		fields: { 'note+': 'checked logs' },
		receipt: { op: 1 }
	});
	recordExampleCases(
		{
			unitId: 'function.projects-sessions-plan-tracker-item-mutation',
			symbol: 'planTrackerItemMutation',
			state: 'appends-a-note-and-carries-the-receipt',
			evidence: 'examples-cases',
			file: 'appends-a-note-and-carries-the-receipt.json'
		},
		[
			{
				name: 'note transition preserves the caller receipt',
				input: { request, context },
				output: plan
			}
		]
	);
});

test('Finishing an item clears its reminder', () => {
	const request = {
		action: 'done' as const,
		item: { id: 'item01', title: 'Fix login', status: 'in_progress' },
		body: { note: 'shipped' }
	};
	const plan = planTrackerItemMutation(request, context);
	expect(plan.fields).toEqual({
		status: 'done',
		blocked_on: null,
		blocked_owner: null,
		blocked_recheck_at: null,
		blocked_approval: null,
		remind_at: null,
		'note+': 'shipped'
	});
	recordExampleCases(
		{
			unitId: 'function.projects-sessions-plan-tracker-item-mutation',
			symbol: 'planTrackerItemMutation',
			state: 'finishing-an-item-clears-its-reminder',
			evidence: 'examples-cases',
			file: 'finishing-an-item-clears-its-reminder.json'
		},
		[
			{
				name: 'done transition clears reminder and appends note',
				input: { request, context },
				output: plan
			}
		]
	);
});

test('Rejects a missing title, an empty note or an open flag', () => {
	const addRequest = { action: 'add' as const, itemId: 'abc123', body: { agent: 'harness' } };
	const noteRequest = {
		action: 'note' as const,
		item: { id: 'item01', title: 'Fix login', status: 'open' },
		body: {}
	};
	const flagRequest = {
		action: 'done' as const,
		item: {
			id: 'item02',
			title: 'Billing',
			status: 'open',
			needs_daniel: 1,
			resolved: 0,
			question: 'Should we ship the new billing flow to production?'
		},
		body: {}
	};
	const missingTitle = errorOutput(() => planTrackerItemMutation(addRequest, context));
	const emptyNote = errorOutput(() => planTrackerItemMutation(noteRequest, context));
	const openFlag = errorOutput(() => planTrackerItemMutation(flagRequest, context));
	expect(missingTitle).toMatchObject({ name: 'Error', message: 'title is required', status: 400 });
	expect(emptyNote).toMatchObject({ name: 'Error', message: 'note text required' });
	expect(openFlag.status).toBe(409);
	expect(openFlag.message).toMatch(/^item has an unanswered flag for Daniel/);
	recordExampleCases(
		{
			unitId: 'function.projects-sessions-plan-tracker-item-mutation',
			symbol: 'planTrackerItemMutation',
			state: 'rejects-a-missing-title-an-empty-note-or-an-open-flag',
			evidence: 'examples-cases',
			file: 'rejects-a-missing-title-an-empty-note-or-an-open-flag.json'
		},
		[
			{ name: 'add without title', input: { request: addRequest, context }, output: missingTitle },
			{ name: 'note without text', input: { request: noteRequest, context }, output: emptyNote },
			{
				name: 'done while Daniel flag remains open',
				input: { request: flagRequest, context },
				output: openFlag
			}
		]
	);
});
