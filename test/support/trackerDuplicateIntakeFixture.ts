import { expect } from 'vitest';
import type { TrackerNodeFixture } from './trackerNodeProcess.types';
import { finishedTrackerProcess, fixtureTrackerJson, trackerProcess } from './trackerNodeProcess';

export async function proveDuplicateIntake(spoke: TrackerNodeFixture, id: string, short: string) {
	expect(
		(await trackerProcess(spoke, ['add', 'Synthetic loopback qualification']).exited).code
	).toBe(5);
	expect(await fixtureTrackerJson(spoke, ['note', short, 'Retain this note'])).toMatchObject({
		id,
		notes_log: expect.arrayContaining([
			{ at: expect.any(String), node: spoke.config.node, text: 'Retain this note' },
			expect.objectContaining({
				text: expect.stringContaining('Duplicate add linked to open Tracker item ' + id)
			})
		])
	});
	expect(await fixtureTrackerJson(spoke, ['needs-attention'])).toContainEqual(
		expect.objectContaining({
			item_id: id,
			kind: 'cos-message',
			reason: expect.stringContaining(id)
		})
	);
	await proveSemanticDuplicateIntake(spoke);
}

async function proveSemanticDuplicateIntake(spoke: TrackerNodeFixture) {
	const { id } = await fixtureTrackerJson(spoke, ['add', 'Marketing ads', '--later']);
	const before = await finishedTrackerProcess(spoke, ['add', 'Ad campaigns', '--later']);
	expect(before.code).toBe(5);
	expect(before.stderr).toContain(id.slice(0, 6));
	await fixtureTrackerJson(spoke, ['done', id]);
	const closed = await finishedTrackerProcess(spoke, ['add', 'Ad campaigns', '--later']);
	expect(closed.code).toBe(5);
	expect(closed.stderr).toContain(`tracker reopen ${id.slice(0, 6)}`);
	expect(
		await fixtureTrackerJson(spoke, [
			'add',
			'Ad campaigns',
			'--later',
			'--new',
			'Independent client budget'
		])
	).toMatchObject({ notes: 'Tracker add override: Independent client budget' });
}
