import type { TrackerItem } from '../../src/repositories/projects-sessions/TrackerItemReadRepository.types';
import { openPushAsks } from '../../src/services/projects-sessions/tracker-web-push-service/openPushAsks';
import { test } from 'vitest';
import { recordExampleCases } from '../support/recordExampleCases';
import { expect } from '../verificationExpect';

const target = {
	unitId: 'service.projects-sessions-tracker-web-push-service-open-push-asks',
	symbol: 'openPushAsks',
	evidence: 'examples-cases'
};

/** A flagged item that is an open structured ask unless the extra fields change it. */
function ask(id: string, extra: Partial<TrackerItem> = {}): TrackerItem {
	return {
		id,
		needs_daniel: true,
		resolved: false,
		deleted: false,
		sensitive: false,
		status: 'blocked',
		agent: 'harness',
		question: ' Ship it? ',
		options: [{ label: 'Yes', recommended: true }, { label: 'No' }],
		asked_at: '2026-01-02T00:00:00Z',
		...extra
	} as TrackerItem;
}

test('Lists open structured asks oldest first', () => {
	const flagged = [ask('a'), ask('b', { agent: '  ', asked_at: '2026-01-01T00:00:00Z' })];
	const asks = openPushAsks(flagged);
	expect(asks).toEqual([
		{ itemId: 'b', project: 'Tracker', question: 'Ship it?' },
		{ itemId: 'a', project: 'harness', question: 'Ship it?' }
	]);
	recordExampleCases(
		{
			...target,
			state: 'lists-structured-asks-oldest-first',
			file: 'lists-structured-asks-oldest-first.json'
		},
		[
			{
				name: 'two open asks, the older one with a blank agent',
				input: { flagged },
				output: asks
			}
		]
	);
});

test('Leaves out sensitive, personal, deleted and unstructured items', () => {
	const flagged = [
		ask('s', { sensitive: true }),
		ask('p', { agent: 'personal' }),
		ask('d', { deleted: true }),
		ask('o', { options: [{ label: 'Only', effect: 'Continue', recommended: true }] }),
		ask('c', { question: 'Chief of Staff, please inspect' })
	];
	const asks = openPushAsks(flagged);
	const none = openPushAsks([]);
	expect(asks).toEqual([]);
	expect(none).toEqual([]);
	recordExampleCases(
		{
			...target,
			state: 'leaves-out-sensitive-personal-and-unstructured',
			file: 'leaves-out-sensitive-personal-and-unstructured.json'
		},
		[
			{
				name: 'five flagged items that each fail one rule',
				input: { flagged },
				output: asks
			},
			{
				name: 'no flagged items',
				input: { flagged: [] },
				output: none
			}
		]
	);
});

test('Breaks equal ask times by item id', () => {
	const flagged = [ask('z'), ask('m')];
	const asks = openPushAsks(flagged);
	expect(asks.map(({ itemId }) => itemId)).toEqual(['m', 'z']);
	recordExampleCases(
		{
			...target,
			state: 'breaks-equal-ask-times-by-item-id',
			file: 'breaks-equal-ask-times-by-item-id.json'
		},
		[
			{
				name: 'two asks with the same asked_at, given z then m',
				input: { flagged },
				output: asks
			}
		]
	);
});
