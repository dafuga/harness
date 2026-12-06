import { execFileSync } from 'node:child_process';
import { chmodSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { withSharedCheckLease } from '../scripts/shared-checks/checkLease';

const hook = `#!/bin/sh
count=$(cat "$GIT_DIR/reject-next" 2>/dev/null || echo 0)
if [ "$count" -gt 0 ]; then
	echo $((count - 1)) > "$GIT_DIR/reject-next"
	echo "simulated transient remote failure" >&2
	exit 1
fi
`;

let folder: string;
let remote: string;
let repo: string;
const tree = '4b825dc642cb6eb9a060e54bf8d69288fbee4904';
const ref = `refs/harness/check-inflight/v1/${tree}`;

function git(cwd: string, ...args: string[]): string {
	return execFileSync('git', ['-C', cwd, ...args], { encoding: 'utf8' }).trim();
}

beforeEach(() => {
	folder = mkdtempSync(join(tmpdir(), 'harness-lease-remote-'));
	remote = join(folder, 'remote.git');
	repo = join(folder, 'repo');
	mkdirSync(repo);
	execFileSync('git', ['init', '-q', '--bare', remote]);
	execFileSync('git', ['init', '-q', repo]);
	writeFileSync(join(remote, 'hooks', 'pre-receive'), hook);
	chmodSync(join(remote, 'hooks', 'pre-receive'), 0o755);
	vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] });
});

afterEach(() => {
	vi.useRealTimers();
	vi.restoreAllMocks();
	rmSync(folder, { recursive: true, force: true });
});

test('the lease survives two rejected renewals, logs each, and is released after the check', async () => {
	const logged = vi.spyOn(console, 'error').mockImplementation(() => undefined);
	const candidate = { repo, base: 'base', commit: 'commit', tree };
	let claimed = '';

	const result = await withSharedCheckLease(
		candidate,
		remote,
		new AbortController().signal,
		async () => {
			claimed = git(repo, 'ls-remote', '--refs', remote, ref).split('\t')[0] ?? '';
			expect(claimed).toMatch(/^[0-9a-f]{40}$/);
			writeFileSync(join(remote, 'reject-next'), '2\n');
			await vi.advanceTimersByTimeAsync(45_000);
			await vi.advanceTimersByTimeAsync(5_000);
			expect(git(repo, 'ls-remote', '--refs', remote, ref).split('\t')[0]).toBe(claimed);
			await vi.advanceTimersByTimeAsync(10_000);
			const renewed = git(repo, 'ls-remote', '--refs', remote, ref).split('\t')[0];
			expect(renewed).toMatch(/^[0-9a-f]{40}$/);
			expect(renewed).not.toBe(claimed);
			return 'passed';
		}
	);

	expect(result).toBe('passed');
	const entries = logged.mock.calls.map(([line]) => JSON.parse(String(line)));
	expect(entries).toHaveLength(2);
	expect(entries[0]).toMatchObject({
		event: 'shared-check-lease-renewal-failed',
		attempt: 1,
		outcome: 'retrying',
		nextRetryMs: 5_000,
		ref
	});
	expect(entries[0].error).toContain('simulated transient remote failure');
	expect(entries[1]).toMatchObject({ attempt: 2, nextRetryMs: 10_000 });
	expect(entries[1].owner).toBe(entries[0].owner);
	expect(git(repo, 'ls-remote', '--refs', remote, ref)).toBe('');
});

test('the check is aborted when renewals keep failing past the lease expiry', async () => {
	vi.spyOn(console, 'error').mockImplementation(() => undefined);
	const candidate = { repo, base: 'base', commit: 'commit', tree };
	const outcome = withSharedCheckLease(
		candidate,
		remote,
		new AbortController().signal,
		async (signal) => {
			writeFileSync(join(remote, 'reject-next'), '1000\n');
			await vi.advanceTimersByTimeAsync(200_000);
			expect(signal.aborted).toBe(true);
			return 'unreachable';
		}
	);
	await expect(outcome).rejects.toThrow(/lease expired before it could be renewed/);
});
