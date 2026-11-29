import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { setTimeout as delay } from 'node:timers/promises';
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

test('a queue opener tolerates a concurrent schema lock before reading the version', async () => {
	const home = mkdtempSync(join(tmpdir(), 'resource-schema-lock-'));
	const holder = new DatabaseSync(join(home, 'queue.sqlite'));
	const module = resolve(
		'src/services/execution-runtimes/resource-queue-service/resourceDatabase.ts'
	);
	holder.exec('BEGIN EXCLUSIVE');
	const child = spawn(
		'bun',
		[
			'-e',
			`import { resourceDatabase } from ${JSON.stringify(module)};
		 console.log('opening');
		 resourceDatabase(${JSON.stringify(home)}).close();`
		],
		{ stdio: ['ignore', 'pipe', 'pipe'] }
	);
	const closed = once(child, 'close');
	try {
		await Promise.race([once(child.stdout, 'data'), closed]);
		await delay(200);
		holder.exec('COMMIT');
		expect((await closed)[0]).toBe(0);
	} finally {
		holder.close();
		if (child.exitCode === null) child.kill('SIGTERM');
		await closed;
		rmSync(home, { recursive: true, force: true });
	}
}, 15_000);
