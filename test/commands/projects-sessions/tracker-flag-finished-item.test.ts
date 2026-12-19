import { realpathSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test } from 'vitest';
import { cosSendWindowStart } from '../../../src/utils/projects-sessions/trackerCosSendWindow';
import { withTempDir } from '../../support/temporary';
import { trackerNeedsYouViews } from '../../support/trackerFinishedFlagViews';
import { notificationSink } from '../../support/trackerNodeAssertions';
import * as node from '../../support/trackerNodeProcess';
import type { TrackerNodeFixture } from '../../support/trackerNodeProcess.types';

const question = 'Sample service is down again. Restart it?';
const flag = ['--option', 'Restart=A session restarts it.', '--option', 'Wait=Keep watching.'];

/** A monitor's item was closed, then the monitor asked on it. The ask must be shown, not dropped. */
test('a structured flag on a done item is shown in every needs-you view until answered', async () => {
	await withTempDir('hnt-', async (temporary) => {
		const root = realpathSync(temporary);
		node.trackerFixtureFiles(root);
		useOfficeHours(root);
		const [api, sync, port] = await node.freeTrackerPorts(3);
		const sink = await notificationSink(port);
		const hub = node.writeTrackerFixture(root, {
			...node.fixtureConfig(root, 'synthetic-hub', api),
			role: 'hub',
			syncPort: sync,
			// The live hub's shape: one batched Chief of Staff webhook.
			notifications: { targets: { cos: { url: sink.base + '/cos' } }, webhook: 'cos' }
		});
		const owner = await node.startTrackerFixture(hub);
		try {
			await proveShownUntilAnswered(hub, () => JSON.stringify([...sink.receipts.values()]));
		} finally {
			expect((await owner.stop()).code).toBe(0);
			await sink.close();
		}
	});
}, 60_000);

function useOfficeHours(root: string): void {
	// Keep all fixture processes on the same advancing Lisbon daytime clock.
	const offset = Date.parse('2026-01-14T12:00:00Z') - Date.now();
	node.privateFixture(
		join(root, 'clock.ts'),
		`const now = Date.now; Date.now = () => now() + (${offset});\n`
	);
	writeFileSync(
		join(root, 'harness'),
		'#!/bin/sh\nexec bun --preload "$HOME/../clock.ts" "$TRACKER_FIXTURE_ENTRY" "$@"\n'
	);
}

async function proveShownUntilAnswered(hub: TrackerNodeFixture, delivered: () => string) {
	const { id } = await node.fixtureTrackerJson(hub, [
		'add',
		'Sample service watch',
		'--agent',
		'sample',
		'--later'
	]);
	await node.fixtureTrackerJson(hub, ['done', id, '--note', 'Recovered']);
	expectEveryView(await trackerNeedsYouViews(hub, id), false);
	expect(delivered()).not.toContain(question);

	const asked = await node.finishedTrackerProcess(hub, [
		...['flag', id, question, ...flag],
		...['--recommend', '1']
	]);
	expect(asked).toMatchObject({ code: 0, stderr: '' });
	expect(asked.stdout).toContain('awaiting Chief of Staff review');
	expectEveryView(await trackerNeedsYouViews(hub, id), false);
	expect(delivered()).not.toContain(question);

	const released = await node.finishedTrackerProcess(hub, [
		'release',
		id,
		question,
		...flag,
		'--recommend',
		'1',
		'--by',
		'Chief of Staff'
	]);
	expect(released).toMatchObject({ code: 0, stderr: '' });
	// useOfficeHours pins all child processes to 2026-01-14T12:00:00Z (Lisbon daytime).
	if (cosSendWindowStart(Date.parse('2026-01-14T12:00:00Z')) !== null) {
		expect(released.stdout).toContain('DONE, NEEDS DANIEL');
		expectEveryView(await trackerNeedsYouViews(hub, id), true);
		expect((await node.finishedTrackerProcess(hub, ['digest'])).stdout).toContain(
			'ITEM DONE, FLAG STILL OPEN'
		);
		// Chief of Staff is pushed the ask itself, without waiting for anyone to open a view.
		await expect.poll(delivered, { timeout: 20_000 }).toContain(question);
		expect(delivered()).toContain('NEEDS DANIEL');
	} else {
		expect(released.stdout).toContain('DONE, held until 08:00 Lisbon');
		expectEveryView(await trackerNeedsYouViews(hub, id), false);
		expect(delivered()).not.toContain(question);
	}

	expect(
		await node.fixtureTrackerJson(hub, ['answer', id, '--option', '1', '--by', 'Daniel'])
	).toMatchObject({ status: 'done', needs_daniel: false, answer: 'Restart' });
	expectEveryView(await trackerNeedsYouViews(hub, id), false);
}

function expectEveryView(views: Awaited<ReturnType<typeof trackerNeedsYouViews>>, shown: boolean) {
	expect(views).toEqual(Object.fromEntries(Object.keys(views).map((view) => [view, shown])));
}
