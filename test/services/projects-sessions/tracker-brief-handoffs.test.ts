import { expect, test } from 'vitest';
import { formatTrackerHostBrief } from '../../../src/services/projects-sessions/tracker-native-runtime-service/trackerHostBrief';
import type { TrackerItem } from '../../../src/repositories/projects-sessions/TrackerItemReadRepository.types';

/** Successor briefs preserve run-scoped handoffs their run ended before delivery. */
const item = {
	id: 'abcdef1234567890',
	title: 'Synthetic task',
	notes: 'Do the synthetic work.',
	notes_log: [],
	sensitive: false
} as unknown as TrackerItem;

test('a recovery brief preserves undelivered run handoffs until the successor replies once', () => {
	const note = (text: string, index: number) => ({
		at: new Date(Date.UTC(2026, 10, 28, 0, index)).toISOString(),
		node: 'fixture',
		text
	});
	const sent =
		'Hub message abcdef1234-11111111 to run fixture-mac#7: Please take over the prototype folder.';
	const refused =
		'Hub message abcdef1234-11111111 not delivered: run 7 on fixture-mac has ended; it was not sent to any other session';
	const reply = 'Reply to Hub message abcdef1234-11111111: Acknowledged, folder taken over.';
	const lost = { ...item, notes_log: [note(sent, 0), note(refused, 1)] };
	for (const recovery of [false, true]) {
		const brief = formatTrackerHostBrief(lost, 'Finish.', { recovery });
		expect(brief).toContain('## Undelivered handoffs from earlier runs');
		expect(brief).toContain('take over the prototype folder');
		expect(brief).toContain('tracker reply abcdef1234-11111111');
	}
	const acknowledged = formatTrackerHostBrief(
		{ ...item, notes_log: [note(sent, 0), note(refused, 1), note(reply, 2)] },
		'Finish.',
		{ recovery: true }
	);
	expect(acknowledged).not.toContain('## Undelivered handoffs from earlier runs');
	const storedOnly = { ...item, notes_log: [note(sent, 0)] };
	expect(formatTrackerHostBrief(storedOnly, 'Finish.', { recovery: true })).toContain(
		'## Undelivered handoffs from earlier runs'
	);
	expect(formatTrackerHostBrief(storedOnly, 'Finish.')).not.toContain(
		'## Undelivered handoffs from earlier runs'
	);
});
