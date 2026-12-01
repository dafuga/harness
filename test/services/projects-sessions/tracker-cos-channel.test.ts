import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test, vi } from 'vitest';
import { readClaudeCosReceipts } from '../../../src/adapters/projects-sessions/tracker-tmux-adapter/readClaudeCosReceipt';
import {
	cosReceiptReference,
	sendWatchdogAlerts
} from '../../../src/services/projects-sessions/tracker-native-runtime-service/trackerHostCos';
import { trackerCosRound } from '../../../src/services/projects-sessions/tracker-native-runtime-service/trackerCosRound';
import { trackerWatchdogPort } from '../../../src/services/projects-sessions/tracker-native-runtime-service/trackerWatchdogPort';
import { claudePaneFixture } from '../../support/claudePaneFixture';
import {
	alarmAsks,
	cosDeliveryFixture,
	minute,
	readCosPrompts,
	recordedDependencyQueue,
	writeAcceptedPrompts
} from '../../support/trackerCosDeliveryFixture';
import { withTempDir } from '../../support/temporary';

test(
	'CoS gets decision previews ahead of FYIs within the 80x24 composer',
	() =>
		cosDeliveryFixture(({ store }) =>
			withTempDir('hnt-cos-window-', async (root) => {
				const executable = join(root, 'tmux-fixture');
				writeFileSync(executable, `#!${process.execPath}\n${claudePaneFixture}`, { mode: 0o700 });
				writeFileSync(join(root, 'mode'), 'window-80x24');
				const queue = recordedDependencyQueue()
					.slice(0, 3)
					.map((alert, index) => ({
						...alert,
						kind: 'alert',
						item_id: `alert${index}0000`,
						reason: [
							'FYI the fixture finished. '.repeat(16),
							'Need your call on the fixture gate, please choose A for today or B for tomorrow. '.repeat(
								6
							),
							'Please decide on the fixture handoff. '.repeat(9)
						][index],
						slots: 'Busy slots. '.repeat(140)
					}));
				const started = performance.now();
				let clock = Date.UTC(2026, 10, 27, 15);
				const date = vi
					.spyOn(Date, 'now')
					.mockImplementation(() => clock + performance.now() - started);
				try {
					const driver = trackerWatchdogPort(
						{ tmux: executable, chiefOfStaff: true },
						'daniel-primary-mbp'
					);
					const signal = AbortSignal.timeout(22_000);
					await sendWatchdogAlerts(store, driver, queue, signal);
					const pane = JSON.parse(readFileSync(join(root, 'state'), 'utf8'));
					expect(pane.enters, 'the first batch must submit in the 80x24 pane').toBe(1);
					for (let round = 0; round < 2; round++) {
						clock += 6 * minute;
						await sendWatchdogAlerts(store, driver, queue, signal);
					}
					const prompts = readCosPrompts(root);
					expect(prompts).toHaveLength(3);
					expect(
						Math.max(...prompts.map((prompt) => Buffer.byteLength(prompt)))
					).toBeLessThanOrEqual(450);
					expect(prompts[0]).toContain(queue[1].reason.slice(0, 200));
					expect(prompts[1]).toContain(queue[2].reason.slice(0, 200));
					expect(prompts[2]).toContain(queue[0].reason.slice(0, 200));
					expect(prompts[0]).not.toContain('FYI');
					expect(prompts[1]).not.toContain('FYI');
					expect(JSON.parse(store.getMeta('watchdog_cos_sent') ?? '[]')).toHaveLength(3);
				} finally {
					date.mockRestore();
				}
			})
		),
	25_000
);

test('Claude transcript receipts prevent another send when tmux misses acceptance', () =>
	cosDeliveryFixture(async ({ store, items }) => {
		const queue = recordedDependencyQueue();
		const rows = queue.map((alert) => ({
			id: alert.id,
			line: `[${alert.item_id.slice(0, 6)}] ${alert.host}: ${alert.reason.slice(0, 500)}`,
			reference: cosReceiptReference(alert),
			since: alert.at
		}));
		let clock = Math.max(...queue.map(({ at }) => at)) + 20 * minute;
		await withTempDir('hnt-cos-transcript-', async (root) => {
			writeAcceptedPrompts(root, rows, new Date(clock).toISOString());
			const sent: string[][] = [];
			const driver = {
				scan: async () => null,
				nudge: async () => false,
				receipts: () => readClaudeCosReceipts('/fixture/cos', rows, root),
				send: async (batch: Readonly<typeof queue>) => {
					sent.push(batch.map(({ id }) => id));
					return false;
				}
			};
			const watchdog = trackerCosRound(store, driver, { now: () => clock, local: () => queue });
			const signal = new AbortController().signal;
			await watchdog.run(signal, false);
			clock += 5 * minute;
			await watchdog.run(signal, false);
			expect(sent).toEqual([]);
			expect(alarmAsks(items, clock)).toEqual([]);
		});
	}));
