import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test, vi } from 'vitest';
import { sendWatchdogAlerts } from '../../../src/services/projects-sessions/tracker-native-runtime-service/trackerHostCos';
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

/** Routine session messages, as long as the ones that waited five hours on 1 Dec. */
function notices(texts: readonly string[]): TrackerWatchdogAlert[] {
	return texts.map((reason, index) => ({
		...alert('alert', afternoon - 30 * minute + index * 1000),
		id: `fixture:notice${index}:alert`,
		item_id: `note${index}x0000`,
		reason,
		identity: reason
	}));
}

/** Send to a real pane port over the fake tmux, `rounds` times, a little over two minutes apart. */
async function deliver(queue: readonly TrackerWatchdogAlert[], rounds: number) {
	let prompts: string[] = [];
	let receipts: string[] = [];
	await cosDeliveryFixture(({ store }) =>
		withTempDir('hnt-cos-batch-', async (root) => {
			const executable = join(root, 'tmux-fixture');
			writeFileSync(executable, `#!${process.execPath}\n${claudePaneFixture}`, { mode: 0o700 });
			writeFileSync(join(root, 'mode'), 'window-80x24');
			const started = performance.now();
			let clock = afternoon;
			const date = vi
				.spyOn(Date, 'now')
				.mockImplementation(() => clock + performance.now() - started);
			try {
				const driver = trackerWatchdogPort(
					{ tmux: executable, chiefOfStaff: true },
					'daniel-primary-mbp'
				);
				const signal = AbortSignal.timeout(22_000);
				for (let round = 0; round < rounds; round++) {
					await sendWatchdogAlerts(store, driver, queue, signal);
					clock += 2 * minute + 5000;
				}
				expect(JSON.parse(readFileSync(join(root, 'state'), 'utf8')).scrolled).not.toBe(true);
				prompts = readCosPrompts(root);
				receipts = JSON.parse(store.getMeta('watchdog_cos_sent') ?? '[]');
			} finally {
				date.mockRestore();
			}
		})
	);
	return { prompts, receipts };
}

test('seven long routine messages reach the pane in three sends, two minutes apart', async () => {
	const queue = notices(
		[0, 1, 2, 3, 4, 5, 6].map((index) =>
			index === 3
				? 'Notice 3: done.'
				: `Notice ${index}: `.padEnd(300, 'the landing check is waiting on the fixture. ')
		)
	);
	const { prompts, receipts } = await deliver(queue, 3);
	expect(prompts).toHaveLength(3);
	expect(receipts.sort()).toEqual(queue.map(({ id }) => id).sort());
	for (const prompt of prompts) expect(Buffer.byteLength(prompt)).toBeLessThanOrEqual(450);
	for (const { item_id, reason } of queue) {
		const row = `[${item_id.slice(0, 6)}] ${reason.slice(0, 70)}`;
		expect(prompts.filter((prompt) => prompt.includes(row))).toHaveLength(1);
	}
	expect(prompts[0], 'a shortened preview says that it was cut').toMatch(/\S… \| \[note1x\] /);
	expect(prompts.join('\n'), 'a short message is shown whole').toContain('Notice 3: done. | ');
	expect(prompts[2], 'a message alone keeps its 200 characters').toContain(
		queue[6].reason.slice(0, 200)
	);
}, 25_000);

test('a message for several items names each of them once', async () => {
	const [carrier] = notices(['The Desktop fix landed; rebase and land.']);
	const also = ['second0000', 'third00000'];
	const { prompts } = await deliver([{ ...carrier, also }], 1);
	expect(prompts).toHaveLength(1);
	expect(prompts[0]).toContain('[note0x,second,third0] The Desktop fix landed; rebase and land.');
}, 25_000);
