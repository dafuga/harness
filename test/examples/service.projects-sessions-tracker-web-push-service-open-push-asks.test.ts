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

function record(state: string, file: string, cases: Parameters<typeof recordExampleCases>[1]) {
	recordExampleCases({ unitId, symbol, state, evidence: 'examples-cases', file }, cases);
}

test('an open ask maps to id, project and trimmed question', () => {
	const result = openPushAsks([ask('a', { agent: ' harbor ', question: '  Go?  ' })]);
	expect(result).toEqual([{ itemId: 'a', project: 'harbor', question: 'Go?' }]);
	const blank = openPushAsks([ask('b', { agent: null }), ask('c', { agent: '  ' })]);
	expect(blank.map((item) => item.project)).toEqual(['Tracker', 'Tracker']);
	record('maps', 'maps.json', [
		{
			name: 'padded agent and question are trimmed',
			input: { agent: ' harbor ', question: '  Go?  ' },
			output: result
		},
		{
			name: 'null or blank agent is the Tracker project',
			input: { agent: [null, '  '] },
			output: blank
		}
	]);
});

test('oldest first by asked_at, then updated_at, then id', () => {
	const items = [
		ask('b', { asked_at: '2026-01-02T00:00:00Z' }),
		ask('d', { asked_at: '2026-01-01T00:00:00Z' }),
		ask('c', { updated_at: '2026-01-01T00:00:00Z' }),
		ask('z')
	];
	const ids = openPushAsks(items).map((item) => item.itemId);
	expect(ids).toEqual(['z', 'c', 'd', 'b']);
	record('sort', 'sort.json', [
		{
			name: 'asked, updated and untimed asks sort oldest first',
			input: { ids: ['b', 'd', 'c', 'z'] },
			output: ids
		}
	]);
});

test('deleted, sensitive and personal items are excluded', () => {
	const excluded = [
		ask('d1', { deleted: true }),
		ask('s1', { sensitive: true }),
		ask('p1', { agent: 'personal' }),
		ask('p2', { agent: 'dad' }),
		ask('p3', { agent: 'family' }),
		ask('p4', { agent: 'personal-notes' })
	];
	const result = openPushAsks(excluded);
	expect(result).toEqual([]);
	record('excludes-private', 'excludes-private.json', [
		{
			name: 'private and personal asks are never listed',
			input: {
				agents: ['personal', 'dad', 'family', 'personal-notes'],
				deleted: true,
				sensitive: true
			},
			output: result
		}
	]);
});

test('only structured open asks notify', () => {
	const excluded = [
		ask('n1', { needs_daniel: false }),
		ask('n2', { resolved: true }),
		ask('n3', { status: 'ignored' }),
		ask('n4', { question: '  ' }),
		ask('n5', { options: [{ label: 'One', recommended: true }] }),
		ask('n6', { options: [{ label: 'A' }, { label: 'B' }] })
	];
	const valid = ask('ok', {
		options: JSON.stringify([{ label: 'Yes', recommended: true }, { label: 'No' }])
	});
	const result = openPushAsks([...excluded, valid]);
	expect(result).toEqual([{ itemId: 'ok', project: 'harbor', question: 'Go?' }]);
	record('structured-only', 'structured-only.json', [
		{
			name: 'unstructured flags are excluded and a JSON-text option list is included',
			input: { excluded: excluded.length, validOptions: 'JSON text' },
			output: result
		}
	]);
});
