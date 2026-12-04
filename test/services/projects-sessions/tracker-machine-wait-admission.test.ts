import { expect, test } from 'vitest';
import { primary } from '../../support/trackerDispatcherFixture';
import {
	capacityFixture,
	commit,
	incident,
	minute,
	request
} from '../../support/trackerMachineWaitFixture';
import { join } from 'node:path';
import { measureWorkload } from '../../support/measureWorkload';
import { withTempDir } from '../../support/temporary';

const signal = new AbortController().signal;

test('MB2 recovery and an exact focused receipt queue one retry after all prerequisites clear', () =>
	measureWorkload('service.agents-providers-tracker-dispatcher', 'machine-wait-retry', () =>
		withTempDir('tracker-capacity-mock-', async (root) => {
			const fixture = capacityFixture(join(root, 'queue.sqlite'));
			try {
				await verifyReceiptAndHeadroom(fixture);
				await Promise.all([fixture.tick(signal), fixture.tick(signal), fixture.tick(signal)]);
				const item = fixture.item();
				expect(item.status).toBe('open');
				expect(item.auto).toMatch(/^[a-f0-9]{64}$/);
				expect(
					item.notes_log
						.map(({ text }) => text)
						.filter((note) => note.startsWith('Capacity wait cleared'))
				).toEqual([
					expect.stringContaining(
						`passing exact focused receipt: ${request} for ${commit} on ${primary}`
					)
				]);
				expect(fixture.alerts()).toEqual([]);
				await fixture.tick(signal);
				expect(fixture.item().auto).toBe(item.auto);
				expect(fixture.start).not.toHaveBeenCalled();
				await fixture.dispatch(signal);
				await fixture.tick(signal);
				await fixture.dispatch(signal);
				expect(fixture.start).toHaveBeenCalledTimes(1);
			} finally {
				fixture.close();
			}
		})
	));

async function verifyReceiptAndHeadroom(fixture: ReturnType<typeof capacityFixture>) {
	await fixture.block();
	await fixture.tick(signal);
	fixture.at(incident + 31 * minute);
	fixture.sample(1);
	await fixture.tick(signal);
	await fixture.tick(signal);
	expect(fixture.alerts()).toEqual([expect.objectContaining({ kind: 'capacity-check-overdue' })]);
	expect(fixture.item().auto).toBeNull();

	for (const result of [
		{ status: 'failed' },
		{ status: 'cancelled' },
		{ testedCommit: 'x'.repeat(40) },
		{ mode: 'release' }
	]) {
		fixture.receipt(result);
		await fixture.tick(signal);
		expect(fixture.item().auto).toBeNull();
	}

	fixture.receipt();
	fixture.at(incident + 34 * minute);
	await fixture.tick(signal);
	expect(fixture.item().auto).toBeNull();
	fixture.sample(1, incident + 35 * minute);
	await fixture.tick(signal);
	expect(fixture.item().auto).toBeNull();
	fixture.sample(0);
	await fixture.tick(signal);
	expect(fixture.item().auto).toBeNull();
	fixture.sample(1);
}

test('manual decisions, opt-outs and existing retry intents win over evidence', () =>
	withTempDir('tracker-capacity-holds-', async (root) => {
		for (const hold of ['manual', 'next-step', 'opt-out', 'flag', 'pending-launch'] as const) {
			const fixture = capacityFixture(join(root, hold + '.sqlite'));
			try {
				await fixture.block();
				fixture.receipt();
				fixture.sample(1);
				await fixture.hold(hold);
				const before = fixture.item();
				await fixture.tick(signal);
				expect(fixture.item()).toEqual(before);
				expect(fixture.start).not.toHaveBeenCalled();
			} finally {
				fixture.close();
			}
		}
	}));

test('a late unrelated answer does not use manual unblock recovery to clear a typed wait', () =>
	withTempDir('tracker-capacity-answer-', async (root) => {
		const fixture = capacityFixture(join(root, 'queue.sqlite'));
		try {
			await fixture.block();
			expect(fixture.lateAnswer()).toBe(false);
			await fixture.tick(signal);
			expect(fixture.item()).toMatchObject({ status: 'blocked', auto: null });
			await fixture.hold('manual');
			expect(fixture.lateAnswer()).toBe(true);
		} finally {
			fixture.close();
		}
	}));
