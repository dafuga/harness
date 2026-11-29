import { readFile, rm, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { join } from 'node:path';
import { onTestFinished, test } from 'vitest';
import { trackerWorkerClient } from '../src/adapters/projects-sessions/tracker-tmux-adapter/trackerWorkerClient';
import { expect } from './verificationExpect';
import { moduleTaskFixture } from './support/moduleTaskFixture';
import { runHarness } from './support/cli';
import { createTempDirectory } from './support/temporary';

test('a Claude quota rejection pauses the next dispatch with exit 75 and no provider call', async () => {
	const f = await moduleTaskFixture();
	try {
		await f.feature();
		const explicit = { model: 'claude-haiku-5-5', intelligence: 'high' };
		await f.cli(['add', '--input', await f.input(explicit)]);
		await f.cli(['add', '--input', await f.input({ ...explicit, id: 'orders-retry' })]);
		await writeFile(join(f.root, 'mode'), 'quota');
		const rejected = await f.cli(['worker', '--worker', 'owner', '--once', '--json'], false);
		expect(JSON.parse(rejected.stdout).result.error).toBe('Claude quota exhausted.');
		await writeFile(join(f.root, 'mode'), '');
		const blocked = await f.cli(['worker', '--worker', 'owner', '--once', '--json'], false);
		expect(blocked.exitCode).toBe(75);
		expect(JSON.parse(blocked.stdout)).toMatchObject({
			status: 'blocked',
			problems: [expect.stringContaining('quota is exhausted until 2033-05-18T03:33:20.000Z')]
		});
		const calls = (await readFile(join(f.root, 'calls.ndjson'), 'utf8')).trim().split('\n');
		expect(calls, 'only the rejected run reached the provider').toHaveLength(1);
		const retry = JSON.parse((await f.cli(['show', 'orders-retry'])).stdout).task;
		expect(retry).toMatchObject({ status: 'queued', claimHistory: [], attempts: [] });
	} finally {
		await f.dispose();
	}
}, 30000);

/** A stand-in local Tracker that prefers Claude only and records the paths it is asked for. */
async function preferringTracker() {
	const paths: string[] = [];
	const until = new Date(Date.now() + 3_600_000).toISOString();
	const server = createServer((request, response) => {
		paths.push(request.url ?? '');
		response.setHeader('content-type', 'application/json');
		response.end(JSON.stringify({ provider_preference: { provider: 'claude', until } }));
	});
	await new Promise<void>((ready) => server.listen(0, '127.0.0.1', ready));
	const close = () => new Promise<void>((closed) => server.close(() => closed()));
	return { paths, port: (server.address() as AddressInfo).port, close };
}

test.each([
	['up', 'claude-haiku-5-5'],
	['down', 'gpt-6-luna']
])(
	'task worker with the Tracker %s runs an auto task on %s',
	async (state, model) => {
		const f = await moduleTaskFixture();
		const directory = await createTempDirectory('tracker-claude-only-');
		const tracker = await preferringTracker();
		onTestFinished(async () => {
			if (state === 'up') await tracker.close();
			await f.dispose();
			await rm(directory, { recursive: true, force: true });
		});
		if (state === 'down') await tracker.close();
		const config = trackerWorkerClient(directory, {
			node: 'test-node',
			role: 'hub',
			apiPort: tracker.port,
			syncPort: tracker.port === 65535 ? 65534 : tracker.port + 1
		});
		await f.feature();
		await f.cli(['add', '--input', await f.input()]);
		const worker = await runHarness(
			['task', 'worker', '--worker', 'owner', '--once'],
			f.root,
			true,
			{
				PATH: `${join(f.root, 'fixture-bin')}:${process.env.PATH}`,
				HARNESS_TRACKER_CONFIG: config,
				HARNESS_TASK_CPUS: '1',
				HARNESS_TASK_MEMORY_MIB: '256'
			}
		);
		expect(JSON.parse(worker.stdout)).toMatchObject({ status: 'review', result: { model } });
		const calls = await readFile(join(f.root, 'calls.ndjson'), 'utf8');
		expect(calls).toContain(model);
		expect(tracker.paths).toEqual(state === 'up' ? ['/native/v1/autolaunch/preference'] : []);
	},
	30000
);
