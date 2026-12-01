import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test, vi } from 'vitest';
import { sendWatchdogAlerts } from '../../../src/services/projects-sessions/tracker-native-runtime-service/trackerHostCos';
import { trackerWatchdogPort } from '../../../src/services/projects-sessions/tracker-native-runtime-service/trackerWatchdogPort';
import { claudePaneFixture } from '../../support/claudePaneFixture';
import { withTempDir } from '../../support/temporary';
import {
	alert,
	cosDeliveryFixture,
	minute,
	readCosPrompts
} from '../../support/trackerCosDeliveryFixture';

for (const kind of ['chief-review', 'chief-only-review', 'chief-review-emergency'])
	test(
		`a new ${kind} reaches Chief of Staff before the half-hour tick, once`,
		() =>
			cosDeliveryFixture(({ store }) =>
				withTempDir('hnt-cos-cadence-', async (root) => {
					const executable = join(root, 'tmux-fixture');
					writeFileSync(executable, `#!${process.execPath}\n${claudePaneFixture}`, { mode: 0o700 });
					writeFileSync(join(root, 'mode'), 'window-80x24');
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
						const queue = [alert('idle', clock - 5 * minute)];
						await sendWatchdogAlerts(store, driver, queue, signal);
						clock += minute;
						queue.push({ ...alert('relaunch', clock), id: 'routine', item_id: 'routine000' });
						await sendWatchdogAlerts(store, driver, queue, signal);
						expect(readCosPrompts(root), 'routine alerts keep the half-hour tick').toHaveLength(1);
						// Four older routine alerts must not push the held ask out of the batch.
						for (let index = 0; index < 4; index++)
							queue.push({
								...alert('relaunch', clock - minute),
								id: `old-${index}`,
								item_id: `older${index}0000`,
								reason: `Older routine alert ${index}.`
							});
						queue.push({ ...alert(kind, clock), id: 'held-ask', item_id: 'held100000' });
						await sendWatchdogAlerts(store, driver, queue, signal);
						const prompts = readCosPrompts(root);
						expect(prompts).toHaveLength(2);
						expect(prompts[1]).toContain('[held10]');
						await sendWatchdogAlerts(store, driver, queue, signal);
						expect(readCosPrompts(root)).toHaveLength(2);
					} finally {
						date.mockRestore();
					}
				})
			),
		25_000
	);

test(
	'a replay overrun reaches Chief of Staff at night and the decision remains queued',
	() =>
		cosDeliveryFixture(({ store }) =>
			withTempDir('hnt-replay-alert-', async (root) => {
				const executable = join(root, 'tmux-fixture');
				writeFileSync(executable, `#!${process.execPath}\n${claudePaneFixture}`, { mode: 0o700 });
				writeFileSync(join(root, 'mode'), 'window-80x24');
				const started = performance.now();
				const clock = Date.UTC(2026, 11, 1, 0, 30);
				const date = vi
					.spyOn(Date, 'now')
					.mockImplementation(() => clock + performance.now() - started);
				try {
					const driver = trackerWatchdogPort(
						{ tmux: executable, chiefOfStaff: true },
						'daniel-primary-mbp'
					);
					const signal = AbortSignal.timeout(22_000);
					const queue = [
						{ ...alert('chief-review', clock), id: 'held-ask', item_id: 'held100000' },
						{ ...alert('replay-freeze', clock), id: 'replay', item_id: 'replay0000' }
					];
					await sendWatchdogAlerts(store, driver, queue, signal);
					await sendWatchdogAlerts(store, driver, queue, signal);
					const prompts = readCosPrompts(root);
					expect(prompts).toHaveLength(1);
					expect(prompts[0]).toContain('[replay]');
					expect(prompts[0]).not.toContain('[held10]');
				} finally {
					date.mockRestore();
				}
			})
		),
	25_000
);
