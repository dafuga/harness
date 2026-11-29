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

const now = Date.UTC(2026, 10, 25, 15);

test(
	'oversized CoS alerts fit the 80x24 composer and leave room for the next alert',
	() =>
		cosDeliveryFixture(({ store }) =>
			withTempDir('hnt-cos-window-', async (root) => {
				const executable = join(root, 'tmux-fixture');
				writeFileSync(executable, `#!${process.execPath}\n${claudePaneFixture}`, { mode: 0o700 });
				writeFileSync(join(root, 'mode'), 'window-80x24');
				const queue = recordedDependencyQueue().map((alert, index) => ({
					...alert,
					item_id: `alert${index}0000`,
					reason: index === 7 ? 'Urgent access dependency '.repeat(16) : alert.reason,
					slots: 'Busy slots. '.repeat(140)
				}));
				queue.push({
					...queue[7],
					id: 'next-alert',
					item_id: 'next010000',
					reason: 'Another item needs review.',
					at: queue[7].at + 1
				});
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
					for (const alert of queue.slice(0, 7))
						expect(prompts.join(' | ')).toContain(
							`[${alert.item_id.slice(0, 6)}] CoS: credential/access dependency.`
						);
					expect(prompts[1]).toContain('[alert7] See the full alert in Tracker.');
					expect(JSON.parse(store.getMeta('watchdog_cos_sent') ?? '[]')).toContain('next-alert');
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
