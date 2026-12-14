import { appendFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { TrackerNativeRuntimeService } from '../../src/services/projects-sessions/TrackerNativeRuntimeService';
import { loadTrackerNodeConfig } from '../../src/services/projects-sessions/tracker-node-service/trackerNodeConfig';
import { trackerNodeRuntime } from '../../src/services/projects-sessions/tracker-node-service/trackerNodeRuntime';
import { withTempDir } from './temporary';

/** A tracker that only scans the transcripts in one temporary folder, with one transcript. */
export async function withTranscriptScanner(
	run: (scanner: ReturnType<typeof transcriptScanner>) => Promise<void>
) {
	await withTempDir('harness-transcript-', async (root) => {
		const database = new DatabaseSync(':memory:');
		try {
			await run(transcriptScanner(root, database));
		} finally {
			database.close();
		}
	});
}

function transcriptScanner(root: string, database: DatabaseSync) {
	const config = transcriptOnlyConfig(root);
	const start = () =>
		new TrackerNativeRuntimeService(database, { ...trackerNodeRuntime(config), now: () => 1 });
	let runtime = start();
	const log = join(root, '00000000-0000-0000-0000-000000000001.jsonl');
	const signal = new AbortController().signal;
	const request = (path: string, init?: RequestInit) =>
		runtime.items.handle(new Request('http://fixture.invalid/items' + path, init));
	return {
		log,
		signal,
		runtime: () => runtime,
		restart: () => (runtime = start()),
		write: (text: string) =>
			appendFileSync(log, JSON.stringify({ type: 'tool_output', text }) + '\n'),
		tick: () => runtime.watchdog!.tick(signal),
		items: async () =>
			(await (await request('?status=all')).json()) as { id: string; status: string }[],
		item: async (id: string) => (await request('/' + id)).json(),
		done: (id: string) => request(`/${id}/done`, { method: 'POST', body: '{"force":true}' }),
		alerts: () =>
			runtime.watchdog!.alerts().filter(({ kind }) => kind.startsWith('credential exposure:'))
	};
}

function transcriptOnlyConfig(root: string) {
	const file = join(root, 'tracker.json');
	const syncSecretFile = join(root, 'sync');
	writeFileSync(syncSecretFile, 'synthetic-tracker-sync-key', { mode: 0o600 });
	writeFileSync(
		file,
		JSON.stringify({
			version: 1,
			node: 'fixture-node',
			role: 'hub',
			apiPort: 49291,
			syncPort: 49292,
			database: join(root, 'journal'),
			syncSecretFile,
			legacyFenceFile: join(root, 'fence'),
			hostEffects: {
				mode: 'active',
				checkpoint: 'fixture',
				watchdog: { transcriptRoots: [root] }
			}
		}),
		{ mode: 0o600 }
	);
	return loadTrackerNodeConfig(file);
}
