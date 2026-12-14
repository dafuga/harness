import { DatabaseSync } from 'node:sqlite';
import { expect } from 'vitest';
import { TrackerOperationRepository } from '../../src/repositories/projects-sessions/TrackerOperationRepository';
import { fixtureTrackerJson } from './trackerNodeProcess';
import type { TrackerNodeFixture } from './trackerNodeProcess.types';

const question = 'Is the fixture ready?';

/** The next CLI operation inherits the note's clock, inside Lisbon's delivery window. */
function beginDaytimeReview(spoke: TrackerNodeFixture, id: string) {
	const database = new DatabaseSync(spoke.config.database);
	try {
		const noonTomorrow = new Date().setUTCHours(36, 0, 0, 0);
		database.exec('PRAGMA busy_timeout = 5000');
		const journal = new TrackerOperationRepository(database, () => noonTomorrow);
		journal.appendLocal({
			node: spoke.config.node,
			itemId: id,
			fields: { 'note+': 'Daytime fixture review' }
		});
	} finally {
		database.close();
	}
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
	beginDaytimeReview(spoke, id);
	const release = ['release', id, question, ...choices, '--by', 'Chief of Staff'];
	expect(await fixtureTrackerJson(spoke, release)).toMatchObject({ needs_daniel: true });
}
