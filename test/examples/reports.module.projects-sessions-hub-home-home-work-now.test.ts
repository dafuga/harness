import { test } from 'vitest';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';
import { homeWorkNow } from '../../packages/reports/src/lib/projects-sessions/hub-home/homeWorkNow';
import type { TrackerItemRecord } from '../../packages/reports/src/lib/projects-sessions/project-overview/projectOverviewTracker.types';

const item: TrackerItemRecord = {
	id: 'home-work-now-example',
	title: 'Prepare planning board',
	status: 'in_progress',
	updated_at: '2026-11-29T10:00:00.000Z'
};

test('Shows the blocker reason when present', () => {
	const blocked = {
		...item,
		status: 'blocked',
		blocked_reason: 'Awaiting the drawing',
		stage: 'build'
	} satisfies TrackerItemRecord;
	const fallback = {
		...item,
		status: 'blocked',
		question: 'Need the drawing approved'
	} satisfies TrackerItemRecord;
	const reason = homeWorkNow(blocked);
	const question = homeWorkNow(fallback);
	expect(reason).toBe('Blocked: Awaiting the drawing');
	expect(question).toBe('Blocked: Need the drawing approved');
	recordExampleCases(
		{
			unitId: 'reports.module.projects-sessions-hub-home-home-work-now',
			symbol: 'homeWorkNow',
			state: 'shows-the-blocker-reason-when-present',
			evidence: 'examples-cases',
			file: 'shows-the-blocker-reason-when-present.json'
		},
		[
			{
				name: 'blocked item with a reason and planning milestone',
				input: blocked,
				output: reason
			},
			{
				name: 'blocked item uses its question when the reason is absent',
				input: fallback,
				output: question
			}
		]
	);
});

test('Skips system notes when finding the last progress update', () => {
	const input = {
		...item,
		notes_log: [
			{ at: '2026-11-29T09:00:00.000Z', text: 'Working' },
			{ at: '2026-11-29T09:15:00.000Z', text: 'Draft verified' },
			{ at: '2026-11-29T09:30:00.000Z', text: 'watchdog notice' },
			{ at: '2026-11-29T09:45:00.000Z', text: 'Area claim on demo' }
		]
	} satisfies TrackerItemRecord;
	const output = homeWorkNow(input);
	expect(output).toBe('Draft verified');
	recordExampleCases(
		{
			unitId: 'reports.module.projects-sessions-hub-home-home-work-now',
			symbol: 'homeWorkNow',
			state: 'skips-system-notes-when-finding-the-last-progress-update',
			evidence: 'examples-cases',
			file: 'skips-system-notes-when-finding-the-last-progress-update.json'
		},
		[{ name: 'human notes followed by automated notes', input, output }]
	);
});

test('Combines the claim and last progress note', () => {
	const input = {
		...item,
		area_claim: 'Planning board',
		notes_log: [{ at: '2026-11-29T09:15:00.000Z', text: 'Draft verified' }]
	} satisfies TrackerItemRecord;
	const output = homeWorkNow(input);
	expect(output).toBe('Planning board · Draft verified');
	recordExampleCases(
		{
			unitId: 'reports.module.projects-sessions-hub-home-home-work-now',
			symbol: 'homeWorkNow',
			state: 'combines-the-claim-and-last-progress-note',
			evidence: 'examples-cases',
			file: 'combines-the-claim-and-last-progress-note.json'
		},
		[{ name: 'claim with a human progress note', input, output }]
	);
});

test('Returns the claim or null when progress has no note', () => {
	const claimed = { ...item, area_claim: 'Planning board' } satisfies TrackerItemRecord;
	const empty = { ...item } satisfies TrackerItemRecord;
	const claim = homeWorkNow(claimed);
	const none = homeWorkNow(empty);
	expect(claim).toBe('Planning board');
	expect(none).toBeNull();
	recordExampleCases(
		{
			unitId: 'reports.module.projects-sessions-hub-home-home-work-now',
			symbol: 'homeWorkNow',
			state: 'returns-the-claim-or-null-when-progress-has-no-note',
			evidence: 'examples-cases',
			file: 'returns-the-claim-or-null-when-progress-has-no-note.json'
		},
		[
			{ name: 'claim without a human milestone', input: claimed, output: claim },
			{ name: 'no claim or human milestone', input: empty, output: none }
		]
	);
});
