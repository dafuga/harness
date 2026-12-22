import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach, expect, it, vi } from 'vitest';
import * as client from '../scripts/shared-checks/checkUnitClient';
import { readActivePoolRecord } from '../scripts/shared-checks/checkUnitPoolRegistry';
import type { UnitJob } from '../scripts/shared-checks/checkUnitProtocol.types';
import { poolLog, withPoolOutput } from '../scripts/shared-checks/TestFactory/checkUnitPoolLog';
import { runJobs } from '../scripts/shared-checks/TestFactory/checkUnitRunJobs';

afterEach(() => vi.restoreAllMocks());

it('fails only the picture whose request failed twice, and retries the one that failed once', async () => {
	const asked: string[] = [];
	vi.spyOn(client, 'poolCall').mockImplementation(async (_, pin, id) => {
		if (id === 'status') return JSON.stringify({ pin, slots: 2, trial: false });
		asked.push(id);
		if (id === 'broken') throw Error('socket hang up');
		if (id === 'once' && asked.filter((one) => one === id).length === 1) throw Error('timeout');
		return JSON.stringify({ id, elapsedMs: 1 });
	});
	const jobs = ['fine', 'once', 'broken', 'last'].map((id) => ({ id, shot: {} }) as UnitJob);
	const rows = await runJobs('/nowhere', 'abc', jobs);
	expect(rows.map((row) => row.id).sort()).toEqual(['broken', 'fine', 'last', 'once']);
	expect(rows.filter((row) => row.error)).toEqual([
		{ id: 'broken', error: 'Pool request failed twice: socket hang up', elapsedMs: 0 }
	]);
	expect(asked.filter((id) => id === 'broken')).toHaveLength(2);
});

it('never reads the shared pool record when the run keeps its own pool', async () => {
	const home = mkdtempSync(join(tmpdir(), 'pool-own-'));
	const shared = join(home, '.local/state/harness/test-units/active-warm-pool.json');
	mkdirSync(dirname(shared), { recursive: true });
	writeFileSync(shared, '{"socket":"/shared.sock"}');
	vi.stubEnv('HOME', home);
	try {
		expect(readActivePoolRecord()?.socket).toBe('/shared.sock');
		vi.stubEnv('HARNESS_UNIT_POOL_EPHEMERAL', '1');
		expect(readActivePoolRecord()).toBeNull();
	} finally {
		vi.unstubAllEnvs();
		rmSync(home, { recursive: true, force: true });
	}
});

it('adds what the pool printed to the reason it could not be used', () => {
	const root = mkdtempSync(join(tmpdir(), 'pool-log-'));
	try {
		mkdirSync(dirname(poolLog(root)), { recursive: true });
		writeFileSync(poolLog(root), 'error: script "build" exited with code 1\n');
		const error = withPoolOutput(root, Error('Unit pool did not become ready'));
		expect(error.message).toContain('did not become ready');
		expect(error.message).toContain('script "build" exited with code 1');
	} finally {
		rmSync(root, { recursive: true, force: true });
	}
});
