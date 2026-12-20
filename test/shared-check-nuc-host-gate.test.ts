import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { checkGit, emptyCheckCommit } from '../scripts/shared-checks/checkGit';
import { pullNuc } from '../scripts/shared-checks/checkNucPull';
import { HostLeaseTracker } from '../scripts/shared-checks/checkPrimaryHostLeases';
import { createTempDirectory } from './support/temporary';

const prefix = 'refs/harness/nuc/v1/';

function createOffer(home: string) {
	const remote = join(home, 'queue.git');
	checkGit(home, ['init', '-q', '--bare', remote]);
	checkGit(home, ['init', '-q']);
	checkGit(home, ['remote', 'add', 'origin', remote]);
	const job = {
		base: 'a'.repeat(40),
		commit: 'b'.repeat(40),
		tree: 'c'.repeat(40),
		nonce: randomUUID(),
		signature: 'd'.repeat(64),
		owner: randomUUID(),
		expires: Date.now() + 850_000
	};
	const publish = (ref: string, text: string) => {
		const oid = emptyCheckCommit(remote, text + '\n', true);
		checkGit(remote, ['update-ref', ref, oid]);
	};
	publish(
		'refs/harness/check-inflight/v1/' + job.tree,
		`Harness check lease v1\n${Date.now() + 175_000}\n${job.owner}`
	);
	publish(prefix + 'offer', JSON.stringify(job));
	const claimRef = prefix + 'claims/' + job.nonce;
	const ref = (key: string) => checkGit(remote, ['for-each-ref', '--format=%(objectname)', key]);
	return { claimRef, ref };
}

const runNucProof = `
	import { mock } from 'bun:test';
	import { mkdirSync, writeFileSync } from 'node:fs';
	import { join } from 'node:path';
	const home = process.env.HOME;
	const state = join(home, '.local/state/harness/shared-checks');
	mkdirSync(state, { recursive: true });
	mkdirSync(join(home, '.config/harness'), { recursive: true });
	writeFileSync(join(home, '.config/harness/tracker.json'), '{"node":"harbor-mbp-2"}');
	writeFileSync(join(state, 'linux-worker'), 'dcnuc3\\n');
	Object.defineProperty(process, 'platform', { value: 'darwin' });
	process.env.TRACKER_RUN_ID = '1';
	delete process.env.GITHUB_ACTIONS;
	let published = 0, duringPublish = 0;
	mock.module('./scripts/shared-checks/checkCache', () => ({ trustedCheckRemote: () => true }));
	const { HostLeaseTracker } = await import('./scripts/shared-checks/checkPrimaryHostLeases');
	const leases = new HostLeaseTracker();
	mock.module('./scripts/shared-checks/checkNucOffer', () => ({
		publishNucOffer: async () => {
			published++;
			duringPublish = leases.activeCounts().get('dcnuc3') ?? 0;
			return true;
		}
	}));
	const { runNuc } = await import('./scripts/shared-checks/checkPrimaryDispatch');
	const base = 'a'.repeat(40), commit = 'b'.repeat(40), tree = 'c'.repeat(40), sig = 'd'.repeat(64);
	const job = { repo: home, base, commit, tree, signature: sig, owner: 'owner-1', expected: 'exp' };
	const nonce = crypto.randomUUID(), signal = new AbortController().signal;
	const rCap = await runNuc(state, { ...job, hostGate: { capacity: () => ({ admitted: false, availableCpu: 0, availableMemoryMiB: 0 }) } }, nonce, signal);
	const rPlace = await runNuc(state, { ...job, hostGate: { placement: { kind: 'build', needs_ram_gb: 4, needs_cores: 5, recommended: null, ranked: [{ node: 'dcnuc3', role: 'shared', status: 'overloaded', fits: false, score: -1, reasons: [] }] } } }, nonce, signal);
	const held = leases.acquire('dcnuc3', 'busy', 1);
	const rLease = await runNuc(state, { ...job, hostGate: { leases, defaultMaxLeases: 1 } }, nonce, signal);
	held.release();
	const rOk = await runNuc(state, { ...job, hostGate: { leases, defaultMaxLeases: 1 } }, nonce, signal);
	console.log(JSON.stringify({ rCap, rPlace, rLease, rOk, published, duringPublish, after: leases.activeCounts().size }));
`;

let home: string;

beforeEach(async () => {
	home = await createTempDirectory('mock-nuc-gate-');
	vi.stubEnv('HOME', home);
	vi.stubEnv('GIT_ALLOW_PROTOCOL', 'file');
	vi.stubEnv('GIT_CONFIG_GLOBAL', '/dev/null');
	vi.stubEnv('GIT_CONFIG_NOSYSTEM', '1');
});

afterEach(() => {
	vi.unstubAllEnvs();
	rmSync(home, { recursive: true, force: true });
});

test('MOCK pullNuc defers claiming when capacity or lease cap refuses, and releases after running', async () => {
	const q = createOffer(home);
	const run = vi.fn(async () => 'f'.repeat(64));
	await pullNuc(home, new AbortController().signal, run, {
		admit: () => ({ admitted: false, availableCpu: 0, availableMemoryMiB: 0, reason: 'CPU full' })
	});
	expect(run).not.toHaveBeenCalled();
	expect(q.ref(q.claimRef)).toBe('');

	const leases = new HostLeaseTracker();
	const held = leases.acquire('dcnuc3', 'existing', 1);
	await pullNuc(home, new AbortController().signal, run, { leases, maxLeases: 1 });
	expect(run).not.toHaveBeenCalled();
	expect(q.ref(q.claimRef)).toBe('');
	held?.release();

	const admit = vi.fn(() => ({ admitted: true, availableCpu: 4, availableMemoryMiB: 8192 }));
	await pullNuc(home, new AbortController().signal, run, { admit, leases, maxLeases: 1 });
	expect(admit).toHaveBeenCalledTimes(1);
	expect(run).toHaveBeenCalledTimes(1);
	expect(q.ref(q.claimRef)).toMatch(/^[a-f0-9]{40}$/);
	expect(leases.activeCounts().size).toBe(0);
});

test('MOCK nucWorker refuses with exit 75 when optional admit denies capacity', () => {
	const state = join(home, '.local/state/harness/shared-checks');
	mkdirSync(state, { recursive: true });
	mkdirSync(join(home, '.config/harness'), { recursive: true });
	writeFileSync(join(home, '.config/harness/tracker.json'), '{"node":"dcnuc3"}');
	writeFileSync(join(state, 'linux-worker'), 'harbor-mbp-2\n');
	const proof = `
		Object.defineProperty(process, 'platform', { value: 'linux' });
		Object.defineProperty(process, 'arch', { value: 'x64' });
		const { nucWorker } = await import('./scripts/shared-checks/checkPrimaryShard');
		const args = ['${'a'.repeat(40)}', '${'b'.repeat(40)}', '${'c'.repeat(40)}', crypto.randomUUID(), '${'d'.repeat(64)}'];
		const status = await nucWorker(new AbortController().signal, args, () => ({
			admitted: false, availableCpu: 0, availableMemoryMiB: 0, reason: 'overloaded'
		}));
		console.log(JSON.stringify({ status }));
	`;
	const output = execFileSync('bun', ['-e', proof], {
		env: { HOME: home, PATH: process.env.PATH, GIT_ALLOW_PROTOCOL: 'file' },
		encoding: 'utf8',
		timeout: 10_000
	});
	expect(JSON.parse(output.trim())).toEqual({ status: 75 });
	expect(readFileSync(join(state, 'linux-worker'), 'utf8')).toBe('harbor-mbp-2\n');
});

test('MOCK runNuc gates on capacity, placement and bounded leases without enabling hosts', () => {
	const output = execFileSync('bun', ['-e', runNucProof], {
		env: { HOME: home, PATH: process.env.PATH, GIT_ALLOW_PROTOCOL: 'file' },
		encoding: 'utf8',
		timeout: 10_000
	});
	expect(JSON.parse(output.trim())).toEqual({
		rCap: undefined,
		rPlace: undefined,
		rLease: undefined,
		rOk: 'exp',
		published: 1,
		duringPublish: 1,
		after: 0
	});
});
