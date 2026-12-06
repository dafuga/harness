import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { expect, test } from 'vitest';
import { ResourceQueueRepository } from '../../src/services/execution-runtimes/resource-queue-service/ResourceQueueRepository';
import { config, job, snapshot } from '../support/resourceFixture';
test('independent connections cannot double reserve the same available capacity', () => {
	const home = mkdtempSync(join(tmpdir(), 'resource-db-')),
		first = new ResourceQueueRepository(home),
		second = new ResourceQueueRepository(home);
	try {
		const recent = snapshot();
		first.saveSnapshot(recent);
		second.saveSnapshot(snapshot({ sampledAt: recent.sampledAt - 1000 }));
		expect(second.snapshot()?.sampledAt).toBe(recent.sampledAt);
		const a = job({ cpus: 6 }),
			b = job({ cpus: 6 });
		first.add(a);
		second.add(b);
		first.schedule(snapshot(), config);
		second.schedule(snapshot(), config);
		expect(first.all().filter((j) => j.state === 'running')).toHaveLength(1);
		const queued = first.all().find((j) => j.state === 'queued')!;
		first.remove(first.all().find((j) => j.state === 'running')!.id);
		second.schedule(snapshot(), config);
		expect(second.all().find((j) => j.id === queued.id)?.state).toBe('running');
	} finally {
		first.close();
		second.close();
		rmSync(home, { recursive: true, force: true });
	}
});

function openDatabaseInChild(home: string): Promise<{ code: number; stderr: string }> {
	const modulePath = resolve(
		'src/services/execution-runtimes/resource-queue-service/resourceDatabase.ts'
	);
	const script = `import { resourceDatabase } from ${JSON.stringify(modulePath)}; resourceDatabase(${JSON.stringify(home)}).close();`;
	return new Promise((resolveExit, reject) => {
		const child = spawn('bun', ['-e', script], { stdio: ['ignore', 'ignore', 'pipe'] });
		let stderr = '';
		child.stderr.on('data', (chunk) => {
			stderr += String(chunk);
		});
		child.on('error', reject);
		child.on('close', (code) => resolveExit({ code: code ?? 1, stderr }));
	});
}

test('concurrent processes initializing a new resource database do not fail with SQLITE_BUSY', async () => {
	for (let attempt = 0; attempt < 5; attempt++) {
		const home = mkdtempSync(join(tmpdir(), 'resource-db-race-'));
		try {
			const results = await Promise.all(Array.from({ length: 4 }, () => openDatabaseInChild(home)));
			expect(results, `attempt ${attempt}`).toEqual(
				Array.from({ length: 4 }, () => ({ code: 0, stderr: '' }))
			);
		} finally {
			rmSync(home, { recursive: true, force: true });
		}
	}
}, 30_000);
