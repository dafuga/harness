import { EventEmitter } from 'node:events';
import { spawn } from 'node:child_process';
import { constants } from 'node:os';
import { afterEach, beforeEach, test, vi } from 'vitest';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';
import type * as HostWorkMod from '../../src/utils/projects-sessions/trackerHostWork';
import type { TrackerNodeConfig } from '../../src/services/projects-sessions/tracker-node-service/trackerNodeConfig.types';
import { fetchNativeTracker } from '../../src/commands/projects-sessions/tracker-command/fetchNativeTracker';
import { runTrackerHostWork } from '../../src/commands/projects-sessions/tracker-command/runTrackerHostWork';

vi.mock('node:child_process', () => ({ spawn: vi.fn() }));
vi.mock('../../src/commands/projects-sessions/tracker-command/fetchNativeTracker');
vi.mock('../../src/utils/projects-sessions/trackerHostWork', async (orig) => ({
	trackerHostWork: { ...(await orig<typeof HostWorkMod>()).trackerHostWork, renewMs: 5 }
}));

const unitId = 'command.projects-sessions-tracker-command-run-tracker-host-work';
const spawnMock = vi.mocked(spawn);
const fetchMock = vi.mocked(fetchNativeTracker);
const config = { node: 'node-a', role: 'spoke', apiPort: 7790 } as TrackerNodeConfig;
const actor = 'tracker-run-7@node-a';
const stdio = { stdio: 'inherit' };
const run = (args: string[]) => runTrackerHostWork(args, config);

function child(code: number | null = 0, signal: string | null = null, ms = 0, err?: Error) {
	const proc = Object.assign(new EventEmitter(), { kill: vi.fn() });
	setTimeout(() => (err ? proc.emit('error', err) : proc.emit('exit', code, signal)), ms);
	return proc;
}

function ok(status = 200, payload: unknown = {}) {
	const res = {
		ok: status >= 200 && status < 300,
		status,
		body: { cancel: vi.fn(async () => {}) },
		json: async () => payload
	};
	return res as unknown as Response;
}

function row(node: string, role: string, score = 1) {
	return { node, role, status: 'ok', fits: true, score, reasons: [] };
}
const placed = (cores: number, ram: number, ranked: unknown[], recommended?: string) =>
	ok(200, { kind: 'build', needs_cores: cores, needs_ram_gb: ram, recommended, ranked });
const metaBase = { unitId, symbol: 'runTrackerHostWork', evidence: 'examples-cases' };
const rec = (state: string, output: unknown) =>
	recordExampleCases({ ...metaBase, state, file: `${state}.json` }, [
		{ name: state, input: state, output }
	]);

beforeEach(() => {
	vi.spyOn(console, 'error').mockImplementation(() => {});
	vi.stubEnv('TRACKER_RUN_ID', '7');
	spawnMock.mockImplementation(() => child() as never);
	fetchMock.mockResolvedValue(ok());
});

afterEach(() => {
	vi.unstubAllEnvs();
	vi.restoreAllMocks();
	vi.clearAllMocks();
});

test('Claims the lease, runs the command, returns its exit code and releases the lease', async () => {
	spawnMock.mockImplementation(() => child(3) as never);
	const code = await run(['ssh', 'mac-b', '--', 'echo', 'hi']);
	expect(code).toBe(3);
	expect(spawnMock).toHaveBeenCalledTimes(1);
	expect(spawnMock).toHaveBeenCalledWith('echo', ['hi'], stdio);
	expect(fetchMock).toHaveBeenCalledTimes(2);
	const lease = (fetchMock.mock.calls[0]?.[1]?.body as { lease?: string } | undefined)?.lease;
	const base = { kind: 'ssh', host: 'mac-b', run: 7 };
	const uuid = expect.stringMatching(/^[0-9a-f-]{36}$/);
	const post = { method: 'POST', path: '/host-work', body: { ...base, lease: uuid } };
	const del = { method: 'DELETE', path: '/host-work', body: { ...base, lease } };
	expect(fetchMock).toHaveBeenNthCalledWith(1, config, post, actor);
	expect(fetchMock).toHaveBeenNthCalledWith(2, config, del, actor);
	rec('runs-command-under-a-lease-and-returns-its-exit-code', code);
});

test('Returns 128 plus the signal number when the child dies from a signal', async () => {
	spawnMock.mockImplementation(() => child(null, 'SIGTERM') as never);
	const code = await run(['colima', 'mac-b', '--', 'docker', 'ps']);
	expect(code).toBe(128 + constants.signals.SIGTERM);
	const del = expect.objectContaining({ method: 'DELETE' });
	expect(fetchMock).toHaveBeenLastCalledWith(config, del, actor);
	rec('signal-exit-maps-to-128-plus-signal-number', code);
});

test('Prints usage and returns 2 when the run id or the command is missing or the kind is unknown', async () => {
	const r1 = await run(['ssh', 'mac-b']);
	const r2 = await run(['docker', 'mac-b', '--', 'ls']);
	vi.stubEnv('TRACKER_RUN_ID', '');
	const r3 = await run(['ssh', 'mac-b', '--', 'ls']);
	expect([r1, r2, r3]).toEqual([2, 2, 2]);
	expect(console.error).toHaveBeenCalledWith(
		'Usage in a managed run: tracker host-work <ssh|colima> <computer> -- <command> [args...]'
	);
	expect(spawnMock).not.toHaveBeenCalled();
	expect(fetchMock).not.toHaveBeenCalled();
	rec('usage-error-without-run-id-or-command', [r1, r2, r3]);
});

test('Returns 1 without running the command when the lease request is refused', async () => {
	fetchMock.mockResolvedValueOnce(ok(403));
	const code = await run(['ssh', 'mac-b', '--', 'ls']);
	expect(code).toBe(1);
	expect(console.error).toHaveBeenCalledWith('tracker: host work lease request refused (HTTP 403)');
	expect(spawnMock).not.toHaveBeenCalled();
	expect(fetchMock).toHaveBeenCalledTimes(1);
	rec('refused-lease-stops-before-running', code);
});

test('Returns 1 and still releases the lease when the command cannot start', async () => {
	spawnMock.mockImplementationOnce(() => child(0, null, 0, new Error('spawn ENOENT')) as never);
	const code = await run(['ssh', 'mac-b', '--', 'nope']);
	expect(code).toBe(1);
	expect(console.error).toHaveBeenCalledWith('tracker: spawn ENOENT');
	expect(fetchMock.mock.calls.at(-1)?.[1]?.method).toBe('DELETE');
	fetchMock.mockImplementation(async (_c, req) =>
		req.method === 'DELETE' ? Promise.reject(new Error('down')) : ok()
	);
	const second = await run(['ssh', 'mac-b', '--', 'echo', 'ok']);
	expect(second).toBe(0);
	expect(console.error).toHaveBeenCalledWith(
		'tracker: could not release host work. The lease will expire.'
	);
	rec('spawn-failure-still-releases-the-lease', [code, second]);
});

test('Terminates the command and returns 1 when a lease renewal is refused', async () => {
	let posts = 0;
	fetchMock.mockImplementation(async (_c, req) =>
		req.method === 'DELETE' || ++posts === 1 ? ok() : ok(503)
	);
	const slow = child(0, null, 60);
	spawnMock.mockImplementationOnce(() => slow as never);
	const code = await run(['ssh', 'mac-b', '--', 'sleep', '1']);
	expect(code).toBe(1);
	expect(console.error).toHaveBeenCalledWith('tracker: host work lease could not be renewed.');
	expect(slow.kill).toHaveBeenCalledWith('SIGTERM');
	rec('failed-lease-renewal-terminates-and-fails-the-run', code);
});

test('Routes an auto host to this computer when it fits, wrapping the command in harness resources run', async () => {
	fetchMock.mockResolvedValueOnce(placed(1.2, 2, [row('node-a', 'primary', 5)], 'node-a'));
	const code = await run(['ssh', 'auto', '--', 'bun', 'test']);
	expect(code).toBe(0);
	expect(fetchMock).toHaveBeenCalledTimes(1);
	const get = { method: 'GET', path: '/place?kind=build' };
	expect(fetchMock).toHaveBeenCalledWith(config, get, actor);
	expect(spawnMock).toHaveBeenCalledTimes(1);
	const args = 'resources run --heavy-test --cpus 2 --memory-mib 2048 -- bun test'.split(' ');
	expect(spawnMock).toHaveBeenCalledWith('harness', args, stdio);
	rec('auto-host-runs-heavy-test-locally-when-this-computer-fits', code);
});

test('Picks a reachable fitting Mac and runs the quoted command there over ssh under a lease', async () => {
	const res = placed(1, 1, [row('node-b', 'runner', 9), row('box', 'shared', 8)], 'node-b');
	const order: string[] = [];
	fetchMock.mockImplementation(async (_c, req) => {
		order.push(`${req.method}:${req.path}`);
		return req.method === 'GET' ? res : ok();
	});
	spawnMock.mockImplementation((cmd, args) => {
		order.push(`spawn:${cmd}:${String(args?.at(-1) ?? '')}`);
		return child(0) as never;
	});
	const code = await run(['ssh', 'auto', '--', 'bun', "it's"]);
	expect(code).toBe(0);
	const ssh = ['-o', 'BatchMode=yes', '-o', 'ConnectTimeout=5', '--', 'node-b'];
	expect(spawnMock).toHaveBeenNthCalledWith(1, 'ssh', [...ssh, '/usr/bin/true'], stdio);
	const quoted =
		"'harness' 'resources' 'run' '--heavy-test' '--cpus' '1' '--memory-mib' '1024' '--' 'bun' 'it'\\''s'";
	expect(spawnMock).toHaveBeenNthCalledWith(2, 'ssh', [...ssh, quoted], stdio);
	const body = expect.objectContaining({ kind: 'ssh', host: 'node-b' });
	expect(fetchMock).toHaveBeenNthCalledWith(
		2,
		config,
		{ method: 'POST', path: '/host-work', body },
		actor
	);
	const runIdx = order.findIndex((e) => e.includes('harness'));
	expect(order.indexOf('POST:/host-work')).toBeLessThan(runIdx);
	expect(order.at(-1)).toBe('DELETE:/host-work');
	rec('auto-host-routes-to-reachable-remote-mac-over-ssh', code);
});

test('Reports a missing run id, a failed placement, a missing estimate and unreachable computers', async () => {
	const auto = ['ssh', 'auto', '--', 'x'];
	vi.stubEnv('TRACKER_RUN_ID', '');
	expect(await run(auto)).toBe(1);
	expect(console.error).toHaveBeenCalledWith('tracker: Run this inside a managed session.');
	expect(fetchMock).not.toHaveBeenCalled();
	vi.stubEnv('TRACKER_RUN_ID', '7');
	fetchMock.mockResolvedValueOnce(ok(500));
	expect(await run(auto)).toBe(1);
	expect(console.error).toHaveBeenCalledWith('tracker: Heavy test placement failed (HTTP 500).');
	fetchMock.mockResolvedValueOnce(ok(200, { ranked: [] }));
	expect(await run(auto)).toBe(1);
	expect(console.error).toHaveBeenCalledWith(
		'tracker: This Tracker service did not provide a CPU and RAM estimate.'
	);
	fetchMock.mockResolvedValueOnce(placed(1, 1, [row('node-b', 'runner')]));
	spawnMock.mockImplementationOnce(() => child(255) as never);
	expect(await run(auto)).toBe(1);
	expect(console.error).toHaveBeenCalledWith(
		'tracker: Eligible test computers are unreachable over SSH.'
	);
	const ranHeavy = spawnMock.mock.calls.some(([, a]) =>
		String(a?.at(-1) ?? '').includes('harness')
	);
	expect(ranHeavy).toBe(false);
	rec('auto-host-error-messages', 1);
});
