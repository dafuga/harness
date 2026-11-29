import { rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { expect, onTestFinished, test } from 'vitest';
import { TrackerProviderPreferenceAdapter } from '../../../src/adapters/agents-providers/TrackerProviderPreferenceAdapter';
import { trackerWorkerClient } from '../../../src/adapters/projects-sessions/tracker-tmux-adapter/trackerWorkerClient';
import { createTempDirectory } from '../../support/temporary';

const until = new Date(Date.now() + 3_600_000).toISOString();

async function nodeConfig(): Promise<string> {
	const directory = await createTempDirectory('tracker-preference-');
	onTestFinished(() => rm(directory, { recursive: true, force: true }));
	return trackerWorkerClient(directory, {
		node: 'test-node',
		role: 'hub',
		apiPort: 4567,
		syncPort: 4568
	});
}

function answering(body: unknown, status = 200) {
	const requests: Array<{ url: string; init: RequestInit }> = [];
	const fetch = async (url: string, init: RequestInit) => {
		requests.push({ url, init });
		return Response.json(body, { status });
	};
	return { requests, fetch };
}

test('reports the end of a Claude-only preference from the local Tracker', async () => {
	const tracker = answering({ provider_preference: { provider: 'claude', until } });
	const adapter = new TrackerProviderPreferenceAdapter({
		path: await nodeConfig(),
		fetch: tracker.fetch
	});
	expect(await adapter.claudeOnlyUntil()).toBe(until);
	expect(tracker.requests).toHaveLength(1);
	expect(tracker.requests[0].url).toBe('http://127.0.0.1:4567/native/v1/autolaunch/preference');
	expect(tracker.requests[0].init.headers).toEqual({
		'x-harness-tracker-node': 'test-node',
		'x-harness-tracker-role': 'hub'
	});
});

test.each([
	['no preference', { provider_preference: null }, 200],
	[
		'an ended preference',
		{ provider_preference: { provider: 'claude', until: '2020-01-01T00:00:00Z' } },
		200
	],
	['a refusal', { provider_preference: { provider: 'claude', until } }, 503],
	['an unreadable reply', { unexpected: true }, 200]
])('counts %s as off', async (_name, body, status) => {
	const adapter = new TrackerProviderPreferenceAdapter({
		path: await nodeConfig(),
		fetch: answering(body, status).fetch
	});
	expect(await adapter.claudeOnlyUntil()).toBeUndefined();
});

test('keeps a configured worker on Codex when its Tracker is down', async () => {
	const adapter = new TrackerProviderPreferenceAdapter({
		path: await nodeConfig(),
		fetch: async () => {
			throw new Error('connection refused');
		}
	});
	expect(await adapter.active()).toEqual({ provider: 'codex', until: null });
	expect(await adapter.claudeOnlyUntil()).toBeUndefined();
});

test.each(['absent', 'invalid'])('sends no request for an %s configuration', async (kind) => {
	const directory = await createTempDirectory('tracker-preference-');
	onTestFinished(() => rm(directory, { recursive: true, force: true }));
	const path = join(directory, 'tracker.json');
	if (kind === 'invalid') await writeFile(path, '{}', { mode: 0o600 });
	const tracker = answering({ provider_preference: { provider: 'claude', until } });
	const adapter = new TrackerProviderPreferenceAdapter({ path, fetch: tracker.fetch });
	expect(await adapter.claudeOnlyUntil()).toBeUndefined();
	expect(tracker.requests).toHaveLength(0);
});
