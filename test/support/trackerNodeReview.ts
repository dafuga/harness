import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, onTestFinished, vi } from 'vitest';
import { fixtureTrackerJson, privateFixture } from './trackerNodeProcess';
import type { TrackerNodeFixture } from './trackerNodeProcess.types';

const question = 'Is the fixture ready?';

/** Keep the local review, both nodes, and their clients on one advancing daytime clock. */
export function useTrackerOfficeHours(root: string): void {
	const realNow = Date.now.bind(Date);
	const offset = Date.parse('2026-11-29T12:00:00Z') - realNow();
	const clock = vi.spyOn(Date, 'now').mockImplementation(() => realNow() + offset);
	onTestFinished(() => clock.mockRestore());
	privateFixture(
		join(root, 'clock.ts'),
		`const now = Date.now; Date.now = () => now() + (${offset});\n`
	);
	writeFileSync(
		join(root, 'harness'),
		'#!/bin/sh\nexec bun --preload "$HOME/../clock.ts" "$TRACKER_FIXTURE_ENTRY" "$@"\n'
	);
}

/** A session flag stays private on both nodes until Chief of Staff releases it. */
export async function verifyReviewedFlag(
	hub: TrackerNodeFixture,
	spoke: TrackerNodeFixture,
	id: string,
	choices: string[]
) {
	expect(await fixtureTrackerJson(spoke, ['flag', id, question, ...choices])).toMatchObject({
		needs_daniel: false,
		review_status: 'awaiting Chief of Staff review'
	});
	await expect
		.poll(() => fixtureTrackerJson(hub, ['review', id, '--by', 'Chief of Staff']))
		.toMatchObject({ review: { fields: { question } } });
	expect(await fixtureTrackerJson(hub, ['list', '--flagged'])).toEqual([]);
	const release = ['release', id, question, ...choices, '--by', 'Chief of Staff'];
	expect(await fixtureTrackerJson(spoke, release)).toMatchObject({ needs_daniel: true });
}
