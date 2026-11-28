import { readFile, rm } from 'node:fs/promises';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { join } from 'node:path';
import { expect, onTestFinished, test } from 'vitest';
import { trackerWorkerClient } from '../src/adapters/projects-sessions/tracker-tmux-adapter/trackerWorkerClient';
import { moduleTaskFixture } from './support/moduleTaskFixture';
import { runHarness } from './support/cli';
import { createTempDirectory } from './support/temporary';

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
])('task worker with the Tracker %s runs an auto task on %s', async (state, model) => {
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
	const worker = await runHarness(['task', 'worker', '--worker', 'owner', '--once'], f.root, true, {
		PATH: `${join(f.root, 'fixture-bin')}:${process.env.PATH}`,
		HARNESS_TRACKER_CONFIG: config,
		HARNESS_TASK_CPUS: '1',
		HARNESS_TASK_MEMORY_MIB: '256'
	});
	expect(JSON.parse(worker.stdout)).toMatchObject({ status: 'review', result: { model } });
	const calls = await readFile(join(f.root, 'calls.ndjson'), 'utf8');
	expect(calls).toContain(model);
	expect(tracker.paths).toEqual(state === 'up' ? ['/native/v1/autolaunch/preference'] : []);
});
