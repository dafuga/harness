import { existsSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test, vi } from 'vitest';
import { nativeTrackerArgs } from '../../../src/commands/projects-sessions/tracker-command/nativeTrackerRequest';
import { trackerAlertResponse } from '../../../src/services/projects-sessions/tracker-local-api-service/trackerLocalAlert';
import { trackerCosRound } from '../../../src/services/projects-sessions/tracker-native-runtime-service/trackerCosRound';
import { readWatchdogAlerts } from '../../../src/services/projects-sessions/tracker-native-runtime-service/trackerHostWatchdogState';
import type { TrackerWatchdogAlert } from '../../../src/services/projects-sessions/tracker-native-runtime-service/trackerHostWatchdog.types';
import { trackerWatchdogPort } from '../../../src/services/projects-sessions/tracker-native-runtime-service/trackerWatchdogPort';
import { claudePaneFixture } from '../../support/claudePaneFixture';
import {
	alert,
	cosDeliveryFixture,
	minute,
	readCosPrompts
} from '../../support/trackerCosDeliveryFixture';
import { withTempDir } from '../../support/temporary';

const afternoon = Date.UTC(2026, 10, 27, 15);
/** 22:05 Lisbon (WET = UTC in November), when 660ft2 sent its live approval alert. */
const nightApproval = Date.UTC(2026, 10, 30, 22, 5);

function createTmuxFixture(root: string): string {
	const executable = join(root, 'tmux-fixture');
	writeFileSync(executable, `#!${process.execPath}\n${claudePaneFixture}`, { mode: 0o700 });
	writeFileSync(join(root, 'mode'), 'window-80x24');
	return executable;
}

function sentPrompts(root: string): string[] {
	return existsSync(join(root, 'commands')) ? readCosPrompts(root) : [];
}

function notice(id: string, itemId: string, reason: string, at: number): TrackerWatchdogAlert {
	return { ...alert('alert', at), id, item_id: itemId, reason, identity: reason };
}

test('a live phone approval alert jumps the routine cadence and 60s round interval within seconds', async () => {
	await cosDeliveryFixture(({ store }) =>
		withTempDir('hnt-cos-urgent-', async (root) => {
			const executable = createTmuxFixture(root);
			let clock = afternoon;
			const date = vi.spyOn(Date, 'now').mockImplementation(() => clock);
			try {
				const driver = trackerWatchdogPort(
					{ tmux: executable, chiefOfStaff: true },
					'daniel-primary-mbp'
				);
				const routineOne = notice('fx:r1', 'note1x0000', 'Routine status update 1.', clock);
				const routineTwo = notice('fx:r2', 'note2x0000', 'Routine status update 2.', clock + 1000);
				let queue: TrackerWatchdogAlert[] = [routineOne];
				const round = trackerCosRound(store, driver, { now: () => clock, local: () => queue });
				const signal = AbortSignal.timeout(20_000);

				await round.run(signal, false);
				expect(readCosPrompts(root)).toHaveLength(1);

				// 10 seconds later (inside both the 60s round interval and 30m CoS cadence):
				// a routine update waits, but a live phone approval alert is delivered immediately.
				clock += 10_000;
				const approval = notice(
					'fx:live',
					'660ft20000',
					'approval live on iPhone for 660ft2 GitHub step-up (expires in 10 min)',
					clock
				);
				queue = [routineOne, routineTwo, approval];
				await round.run(signal, false);

				const prompts = readCosPrompts(root);
				expect(prompts).toHaveLength(2);
				expect(prompts[1]).toContain('[660ft2] approval live on iPhone');
				expect(prompts[1]).not.toContain('Routine status update 2');
			} finally {
				date.mockRestore();
			}
		})
	);
}, 25_000);

test('a time-critical live approval reaches CoS at 22:05 Lisbon while routine alerts stay held', async () => {
	await cosDeliveryFixture(({ store }) =>
		withTempDir('hnt-cos-urgent-night-', async (root) => {
			const executable = createTmuxFixture(root);
			let clock = nightApproval;
			const date = vi.spyOn(Date, 'now').mockImplementation(() => clock);
			try {
				const driver = trackerWatchdogPort(
					{ tmux: executable, chiefOfStaff: true },
					'daniel-primary-mbp'
				);
				const routine = notice('fx:night-r', 'note9x0000', 'Routine overnight note.', clock);
				const queue: TrackerWatchdogAlert[] = [routine];
				const round = trackerCosRound(store, driver, { now: () => clock, local: () => queue });
				const signal = AbortSignal.timeout(20_000);

				await round.run(signal, false);
				expect(sentPrompts(root)).toHaveLength(0);

				clock += 10_000;
				const approval = notice(
					'fx:night-live',
					'660ft20000',
					'approval live on iPhone for 660ft2 (10-min window)',
					clock
				);
				queue.push(approval);
				await round.run(signal, false);

				const prompts = sentPrompts(root);
				expect(prompts).toHaveLength(1);
				expect(prompts[0]).toContain('[660ft2] approval live on iPhone');
				expect(prompts[0]).not.toContain('Routine overnight note');
			} finally {
				date.mockRestore();
			}
		})
	);
}, 25_000);

test('tracker alert --urgent parses and records an urgent-alert that delivers immediately', async () => {
	const parsed = nativeTrackerArgs(['alert', '660ft2', 'Face ID request waiting', '--urgent']);
	expect(parsed.request).toMatchObject({
		method: 'POST',
		path: '/items/660ft2/alert',
		body: { text: 'Face ID request waiting', urgent: true }
	});

	await cosDeliveryFixture(async ({ store, items }) => {
		const request = new Request('http://tracker/items/660ft2/alert', {
			method: 'POST',
			headers: { 'content-type': 'application/json' },
			body: JSON.stringify({ text: 'Custom urgent ping', urgent: true })
		});
		const response = await trackerAlertResponse(request, '660ft2', {
			store,
			items,
			options: { now: () => afternoon + minute }
		});
		expect(response.status).toBe(200);
		const receipt = (await response.json()) as { kind: string };
		expect(receipt.kind).toBe('urgent-alert');
		const stored = Object.values(readWatchdogAlerts(store));
		expect(stored.some((entry) => entry.kind === 'urgent-alert')).toBe(true);
	});
});
