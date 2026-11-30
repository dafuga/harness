import { test } from 'vitest';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';
import { openPushAsks } from '../../src/services/projects-sessions/tracker-web-push-service/openPushAsks';

const unitId = 'service.projects-sessions-tracker-web-push-service-open-push-asks';
const symbol = 'openPushAsks';

function ask(id: string, extra: Record<string, unknown> = {}) {
	return {
		id,
		agent: 'harbor',
		deleted: false,
		sensitive: false,
		needs_daniel: true,
		resolved: false,
		status: 'open',
		question: 'Go?',
		options: [{ label: 'Yes', recommended: true }, { label: 'No' }],
		...extra
	} as never;
}

function ids(asks: ReturnType<typeof openPushAsks>) {
	return asks.map((item) => item.itemId);
}

test('An open ask maps to id, project and trimmed question', () => {
	const mapped = openPushAsks([ask('a', { agent: ' harbor ', question: '  Go?  ' })]);
	expect(mapped).toEqual([{ itemId: 'a', project: 'harbor', question: 'Go?' }]);
	const nullAgent = openPushAsks([ask('b', { agent: null })]);
	const blankAgent = openPushAsks([ask('c', { agent: '  ' })]);
	expect(nullAgent).toEqual([{ itemId: 'b', project: 'Tracker', question: 'Go?' }]);
	expect(blankAgent).toEqual([{ itemId: 'c', project: 'Tracker', question: 'Go?' }]);
	recordExampleCases(
		{
			unitId,
			symbol,
			state: 'maps',
			evidence: 'examples-cases',
			file: 'maps.json'
		},
		[
			{
				name: 'padded agent and question are trimmed into project and question',
				input: [ask('a', { agent: ' harbor ', question: '  Go?  ' })],
				output: mapped
			},
			{
				name: 'null agent maps to the Tracker project',
				input: [ask('b', { agent: null })],
				output: nullAgent
			},
			{
				name: 'blank agent maps to the Tracker project',
				input: [ask('c', { agent: '  ' })],
				output: blankAgent
			}
		]
	);
});

test('Oldest first by asked_at, then updated_at, then id', () => {
	const input = [
		ask('b', { asked_at: '2026-01-02T00:00:00Z' }),
		ask('d', { asked_at: '2026-01-01T00:00:00Z' }),
		ask('c', { updated_at: '2026-01-01T00:00:00Z' }),
		ask('z')
	];
	const sorted = openPushAsks(input);
	expect(ids(sorted)).toEqual(['z', 'c', 'd', 'b']);
	recordExampleCases(
		{
			unitId,
			symbol,
			state: 'sort',
			evidence: 'examples-cases',
			file: 'sort.json'
		},
		[
			{
				name: 'asks without times sort first, then by asked_at, updated_at and id',
				input,
				output: sorted
			}
		]
	);
});

test('Deleted, sensitive and personal items are excluded', () => {
	const input = [
		ask('d1', { deleted: true }),
		ask('s1', { sensitive: true }),
		ask('p1', { agent: 'personal' }),
		ask('p2', { agent: 'dad' }),
		ask('p3', { agent: 'family' }),
		ask('p4', { agent: 'personal-notes' })
	];
	const output = openPushAsks(input);
	expect(output).toEqual([]);
	recordExampleCases(
		{
			unitId,
			symbol,
			state: 'excludes-private',
			evidence: 'examples-cases',
			file: 'excludes-private.json'
		},
		[
			{
				name: 'deleted, sensitive and personal-agent asks produce no push entries',
				input,
				output
			}
		]
	);
});

test('Only structured open asks notify', () => {
	const excluded = [
		ask('n1', { needs_daniel: false }),
		ask('n2', { resolved: true }),
		ask('n3', { status: 'ignored' }),
		ask('n4', { question: '  ' }),
		ask('n5', { options: [{ label: 'One', recommended: true }] }),
		ask('n6', { options: [{ label: 'A' }, { label: 'B' }] })
	];
	const included = ask('y1', {
		options: JSON.stringify([{ label: 'Yes', recommended: true }, { label: 'No' }])
	});
	expect(openPushAsks(excluded)).toEqual([]);
	const output = openPushAsks([included]);
	expect(output).toEqual([{ itemId: 'y1', project: 'harbor', question: 'Go?' }]);
	recordExampleCases(
		{
			unitId,
			symbol,
			state: 'structured-only',
			evidence: 'examples-cases',
			file: 'structured-only.json'
		},
		[
			...excluded.map((item, index) => ({
				name: `excluded ask variant ${index + 1} produces no entry`,
				input: item,
				output: [] as never[]
			})),
			{
				name: 'valid two-option ask with JSON-text options is included',
				input: included,
				output
			}
		]
	);
});
