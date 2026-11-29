import { describe, expect, test } from 'vitest';
import { waitingLine } from '../../../reports/src/components/projects-sessions/hub-home/hubHomeWaiting';
import type { BoardViewCard } from '../../../reports/src/components/projects-sessions/hub-home/hubHomeBoardView.types';

function card(now: string | null, row: Partial<BoardViewCard['row']> = {}): BoardViewCard {
	return {
		column: 'waiting',
		project: 'garden-app',
		row: {
			key: 'item:sample',
			itemId: 'sample',
			title: 'Sample task',
			state: 'blocked',
			outcome: null,
			status: 'blocked',
			stage: null,
			now,
			owner: null,
			computer: null,
			model: null,
			startedAt: null,
			updatedAt: '2026-11-28T19:00:00.000Z',
			...row
		}
	};
}
const line = (reason: string) => waitingLine(card(`Blocked: ${reason}`));

describe('what a Waiting card says it waits on', () => {
	test.each([
		['waiting on Harness tests', 'Waiting on Harness tests'],
		['Waiting for a sample account', 'Waiting for a sample account'],
		[
			'waiting on qz9sam / PR #340 and a publish check; combined verification remains pending',
			'Waiting on [qz9sam] / PR #340 and a publish check'
		],
		['waiting on [xt89zg]', 'Waiting on [xt89zg]'],
		[
			'CoS hold: first training waits for 4 sample ratings and layer t68qg6; resume later',
			'Waiting for 4 sample ratings and layer [t68qg6]'
		],
		[
			'Disk is no longer the blocker. Waiting only for a quiet slot (load under the guard).',
			'Waiting for a quiet slot'
		],
		['blocked on the exact release check. Resume after.', 'Waiting on the exact release check'],
		[
			'Waiting on checks 46018808394 for version 6.2.1. Then land.',
			'Waiting on checks 46018808394 for version 6.2.1'
		],
		['waiting on a sha256 and an oauth2 client', 'Waiting on a sha256 and an oauth2 client'],
		[
			'waiting on https://github.com/example-org/app/pull/7. Then ship.',
			'Waiting on https://github.com/example-org/app/pull/7'
		]
	])('%s', (reason, words) => expect(line(reason)).toBe(words));

	test('a reason without a waiting phrase keeps its first sentence, without triage notes', () => {
		expect(line('Triage ab12cd. Release B shipped. Screenshots are still pending.')).toBe(
			'Waiting: Release B shipped'
		);
		expect(line('Deferred: needs a one-time admin step; ready to run')).toBe(
			'Waiting: Deferred: needs a one-time admin step'
		);
	});

	test('a phrase that says the wait is over is not the thing waited on', () => {
		expect(line('No longer waiting on disk. Needs a quiet slot.')).toBe(
			'Waiting: No longer waiting on disk'
		);
	});

	test('an offline computer is named the way Daniel calls it', () => {
		expect(waitingLine(card(null, { state: 'offline', computer: 'harbor-mbp-2' }))).toBe(
			'Waiting on MacBook 2 to come back online'
		);
		expect(waitingLine(card(null, { state: 'offline' }))).toBe(
			'Waiting on its computer to come back online'
		);
	});

	test('without a recorded reason it says so, and never passes a progress note off as one', () => {
		expect(waitingLine(card(null))).toBe('Waiting: no reason recorded');
		expect(waitingLine(card('Opened the pull request.'))).toBe('Waiting: no reason recorded');
	});
});
