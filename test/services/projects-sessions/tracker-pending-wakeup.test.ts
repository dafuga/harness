import { join } from 'node:path';
import { expect, test, vi } from 'vitest';
import { lastWakeupAt } from '../../../src/services/projects-sessions/tracker-native-runtime-service/trackerWakeupRecord';
import { composer, trackerSlotFixture } from '../../support/trackerSlotFixture';
import type { TrackerSlotFixture } from '../../support/trackerSlotFixture.types';
import { recordWakeup } from '../../support/trackerSlotWakeup';
import { measureWorkload } from '../../support/measureWorkload';
import { withTempDir } from '../../support/temporary';

const noon = Date.parse('2026-11-25T12:00:00Z');
const minute = 60_000;
const running = { state: 'running', outcome: null };
const id = 'wakeup0001';
const pane = 'auto-wakeup-r1';
vi.setConfig({ testTimeout: 90_000 });

const wakeupCase = (name: string, prove: (hub: TrackerSlotFixture) => Promise<void>) =>
	measureWorkload('service.projects-sessions-tracker-native-runtime', name, () =>
		withTempDir('hnt-wake-', async (root) => {
			// Context sampling also reads the home folder's Gemini sessions.
			vi.stubEnv('HOME', root);
			const hub = trackerSlotFixture(root, noon, [join(root, 'transcripts')]);
			try {
				hub.queue(id);
				await hub.advance(0);
				await hub.request(`/items/${id}/start`);
				await hub.advance(5_000);
				await prove(hub);
			} finally {
				hub.database.close();
				vi.unstubAllEnvs();
			}
		})
	);

async function advance(hub: TrackerSlotFixture, ...minutes: number[]) {
	for (const step of minutes) await hub.advance(step * minute);
}

test('a checked-in session waiting on a scheduled wakeup is finished only after its grace', () =>
	wakeupCase('pending-wakeup-check-in', async (hub) => {
		await hub.request(`/items/${id}/note`, {
			text: `watchdog nudge 1/1 sent to ${pane} on daniel-primary-mbp`
		});
		recordWakeup(hub, hub.now() + 40 * minute);
		await hub.advance(minute);
		hub.screen(pane, composer());
		await advance(hub, 16, 16, 10);
		expect(hub.runs(id)).toEqual([running]);
		await advance(hub, 4, 2);
		expect(hub.runs(id)).toEqual([{ state: 'finished', outcome: 'abandoned' }]);
	}));

test('a session waiting on a scheduled wakeup is not nudged', () =>
	wakeupCase('pending-wakeup-no-nudge', async (hub) => {
		// A hand-opened session on the same item is the kind the watchdog still types into.
		const hand = 'wakeup-hand';
		hub.change(hand, { id: '%77', created: Math.floor(hub.now() / 1000), command: 'claude' });
		recordWakeup(hub, hub.now() + 60 * minute);
		hub.screen(hand, composer());
		await advance(hub, 12, 12, 12);
		expect(hub.tmuxInput()).not.toContain('Continue the current task');
		expect(hub.runs(id)).toEqual([running]);
	}));

test('stopping the loop clears its recorded wakeup', () => {
	const due = JSON.stringify({ type: 'user', toolUseResult: { scheduledFor: noon } });
	const stop = JSON.stringify({
		type: 'assistant',
		message: { content: [{ type: 'tool_use', name: 'ScheduleWakeup', input: { stop: true } }] }
	});
	expect(lastWakeupAt([due, '{"half'])).toBe(noon);
	expect(lastWakeupAt([due, stop])).toBeUndefined();
	expect(lastWakeupAt([stop, due])).toBe(noon);
});
