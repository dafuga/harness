import { realpathSync } from 'node:fs';
import { expect } from 'vitest';
import { measureWorkload } from './measureWorkload';
import { notificationSink } from './trackerNotificationSink';
import {
	finishedTrackerProcess,
	fixtureConfig,
	fixtureTrackerJson,
	freeTrackerPorts,
	startTrackerFixture,
	trackerFixtureFiles,
	writeTrackerFixture
} from './trackerNodeProcess';
import type { TrackerNodeFixture } from './trackerNodeProcess.types';
import { withTempDir } from './temporary';

export async function proveTrackerAgentCommands() {
	await measureWorkload('service.projects-sessions-tracker-node', 'cli-agent-completion', () =>
		withTempDir('hnt-', async (temporary) => {
			const root = realpathSync(temporary);
			trackerFixtureFiles(root);
			const [apiPort, syncPort, callbackPort] = await freeTrackerPorts(3);
			const sink = await notificationSink(callbackPort);
			const url = sink.base + '/private-fixture-path';
			const hub = writeTrackerFixture(root, {
				...fixtureConfig(root, 'agent-fixture-hub', apiPort),
				role: 'hub',
				syncPort,
				notifications: { targets: { bot: { url } }, itemCallbacks: ['bot'] }
			});
			try {
				await qualifyRegistration(hub, url);
				await qualifyDeliveryAfterRestart(hub, sink);
			} finally {
				await sink.close();
			}
		})
	);
}

async function qualifyRegistration(hub: TrackerNodeFixture, url: string) {
	const owner = await startTrackerFixture(hub);
	try {
		const run = (args: string[]) => finishedTrackerProcess(hub, ['agent', ...args]);
		expect(await run(['list'])).toMatchObject({ code: 0, stdout: '(no agents)\n' });
		expect(await run(['register', 'fixture bot', '--url', url, '--cmd', 'extra'])).toMatchObject({
			code: 1
		});
		expect(await run(['register', 'fixture bot', '--url', url + '-unlisted'])).toMatchObject({
			code: 1,
			stderr: expect.stringContaining('callback destination is not configured')
		});
		expect(await run(['register', 'fixture bot', '--url', url])).toMatchObject({
			code: 0,
			stdout: `registered fixture bot -> webhook ${new URL(url).host}\n`
		});
	} finally {
		expect((await owner.stop()).code).toBe(0);
	}
}

async function qualifyDeliveryAfterRestart(
	hub: TrackerNodeFixture,
	sink: Awaited<ReturnType<typeof notificationSink>>
) {
	const owner = await startTrackerFixture(hub);
	try {
		const run = (args: string[]) => fixtureTrackerJson(hub, args);
		expect(await run(['agent', 'list'])).toEqual([
			{ name: 'fixture bot', target: `webhook ${new URL(sink.base).host}` }
		]);
		const { id } = await run(['add', 'Bot completion', '--agent', 'fixture bot']);
		await run(['done', id]);
		await expect
			.poll(() => [...sink.receipts.values()], { timeout: 9_000 })
			.toEqual([
				{
					path: '/private-fixture-path',
					body: expect.objectContaining({
						type: 'item',
						events: ['done'],
						item: expect.objectContaining({ id })
					})
				}
			]);
		expect(await finishedTrackerProcess(hub, ['agent', 'rm', 'fixture bot'])).toMatchObject({
			code: 0,
			stdout: 'removed fixture bot\n'
		});
		expect(await run(['agent', 'list'])).toEqual([]);
	} finally {
		expect((await owner.stop()).code).toBe(0);
	}
}
