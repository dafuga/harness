import { mkdirSync, realpathSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import type { TrackerSlotFixture } from './trackerSlotFixture.types';

/** The session's own transcript, ending in the ScheduleWakeup result Claude records. */
export function recordWakeup(hub: TrackerSlotFixture, scheduledFor: number) {
	const root = realpathSync(dirname(hub.tmux));
	const timestamp = new Date(hub.now()).toISOString();
	mkdirSync(join(root, 'transcripts'), { recursive: true });
	writeFileSync(
		join(root, 'transcripts', '00000000-0000-4000-8000-000000000001.jsonl'),
		[
			{ type: 'user', cwd: root, timestamp },
			{ type: 'user', toolUseResult: { scheduledFor, wasClamped: false } }
		]
			.map((row) => JSON.stringify(row))
			.join('\n') + '\n'
	);
}
