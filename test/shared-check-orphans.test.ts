import type * as ChildProcess from 'node:child_process';
import { execFileSync } from 'node:child_process';
import {
	existsSync,
	mkdirSync,
	mkdtempSync,
	readdirSync,
	rmSync,
	symlinkSync,
	writeFileSync
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { describe, expect, test, vi } from 'vitest';
import { checkGit, inCheckWorktree } from '../scripts/shared-checks/checkGit';
import { orphanedCheckClients, parseCheckProcesses } from '../scripts/shared-checks/checkOrphans';

const me = 501;
// Shapes seen on harbor-mbp-2 on 7 Dec 2026 during the queue jam.
const table = parseCheckProcesses(`
    1     0     0 /sbin/launchd
  700     1   501 tmux new-session -d
  710   700   501 sh -c agy
  720   710   501 harness tracker land 95fm8927xw 1200
  730   720   501 bun run check --item 95fm8927xw --exact --json
  731   730   501 bun scripts/shared-checks.ts --item 95fm8927xw --exact --json
  800     1     0 /usr/sbin/sshd
  810   800     0 sshd-session: danielfugere [priv]
  820   810   501 zsh -c export PATH=... bun run check --item live01 --exact --json
  830   820   501 bun run check --item live01 --exact --json
  831   830   501 bun scripts/shared-checks.ts --item live01 --exact --json
 1745     1   501 bash -c export PATH=... bun run check --item egc6ns --exact --json
 2133  1745   501 bun run check --item egc6ns --exact --json
 2136  2133   501 bun scripts/shared-checks.ts --item egc6ns --exact --json
 4827     1   501 harness tracker land dx5w8d 1190
 8778  4827   501 bun run check --item dx5w8d --exact --json
 8779  8778   501 bun scripts/shared-checks.ts --item dx5w8d --exact --json
 9000     1   501 bun run check --item bare01 --json
 9001  9000   501 bun scripts/shared-checks.ts --item bare01 --json
 9100     1   501 bun run check --serve
 9101  9100   501 bun scripts/shared-checks.ts --serve
 9300     1   501 /opt/harness tracker serve --config /tracker.json
 9310  9300   501 bun run check --item svc001 --exact --json
 9311  9310   501 bun scripts/shared-checks.ts --item svc001 --exact --json
 9200     1   777 bash -c bun run check --item other1
 9201  9200   777 bun scripts/shared-checks.ts --item other1
`);

describe('orphaned shared check clients', () => {
	test('finds clients whose wrapper or tracker land was reparented to pid 1', () => {
		expect(orphanedCheckClients(table, me).sort()).toEqual([2136, 8779, 9001]);
	});

	test('keeps clients under a live ssh session, tmux, the tracker service, the serve worker and other users', () => {
		const orphans = orphanedCheckClients(table, me);
		for (const live of [731, 831, 9101, 9201, 9311]) expect(orphans).not.toContain(live);
	});

	test('treats a vanished ancestor as live rather than guessing', () => {
		const partial = parseCheckProcesses(
			'  50    40   501 bun scripts/shared-checks.ts --item gone01\n'
		);
		expect(orphanedCheckClients(partial, me)).toEqual([]);
	});
});

const faults = vi.hoisted(() => ({
	add: [] as string[],
	remove: false,
	paths: [] as string[],
	budgets: [] as number[]
}));

// MOCK failures around real Git operations in a private repository.
vi.mock('node:child_process', async (load) => {
	const child = await load<typeof ChildProcess>();
	return {
		...child,
		spawnSync(file: string, args: string[], options: { timeout: number }) {
			if (args[2] === 'rev-parse') faults.budgets.push(options.timeout);
			if (args[2] !== 'worktree') return child.spawnSync(file, args, options);
			if (args[3] === 'remove' && faults.remove) return { status: 1, stderr: 'cleanup failed' };
			if (args[3] !== 'add') return child.spawnSync(file, args, options);
			const directory = args.at(-2)!;
			faults.paths.push(directory);
			faults.budgets.push(options.timeout);
			const fault = faults.add.shift();
			if (fault === 'partial') {
				mkdirSync(directory);
				writeFileSync(join(directory, 'partial'), 'data');
			} else {
				const result = child.spawnSync(file, args, options);
				if (!fault || result.status !== 0) return result;
			}
			return {
				status: 255,
				error:
					fault === 'timeout'
						? Object.assign(new Error('timeout'), { code: 'ETIMEDOUT' })
						: undefined,
				stderr:
					'https://user:private@example.invalid\nAuthorization: Bearer private\n' +
					'x'.repeat(1000) +
					' https://user:private@example.invalid\nAuthorization: Bearer private' +
					'\nfatal: No space left on device'
			};
		}
	};
});

function snapshotFixture() {
	const home = mkdtempSync(join(tmpdir(), 'check-orphans-'));
	const repo = join(home, 'repo');
	const git = (...args: string[]) =>
		execFileSync('git', ['-C', repo, ...args], { encoding: 'utf8' }).trim();
	mkdirSync(repo);
	git('init', '-q');
	git(
		'-c',
		'user.name=Fixture',
		'-c',
		'user.email=fixture@localhost',
		'commit',
		'-qm',
		'base',
		'--allow-empty'
	);
	const commit = checkGit(repo, ['rev-parse', 'HEAD']);
	const candidate = { repo, commit, base: commit, tree: git('rev-parse', 'HEAD^{tree}') };
	return { home, candidate, git };
}

test.each(['recover', 'timeout', 'exit', 'partial'])(
	'snapshot checkout cleans up after %s',
	async (mode) => {
		const { home, candidate, git } = snapshotFixture();
		try {
			const initial = git('worktree', 'list', '--porcelain');
			const run = vi.fn(async () => 'checked');
			faults.add = mode === 'recover' ? ['timeout'] : [mode];
			if (mode === 'timeout') faults.add.push('timeout');
			const outcome = inCheckWorktree(candidate, home, run);
			if (mode === 'recover') await expect(outcome).resolves.toBe('checked');
			else {
				const detail = await outcome.catch((error: Error) => error.message);
				expect(detail).toContain('git worktree add');
				expect(detail).toContain(mode === 'timeout' ? 'ETIMEDOUT' : '255');
				expect(detail).toContain('No space left on device');
				expect(detail).not.toMatch(/private|Authorization|x{500}/);
			}
			expect(run).toHaveBeenCalledTimes(mode === 'recover' ? 1 : 0);
			const attempts = ['recover', 'timeout'].includes(mode) ? 2 : 1;
			expect(faults.paths).toHaveLength(attempts);
			expect(new Set(faults.paths).size).toBe(attempts);
			expect(faults.budgets.shift()).toBe(30_000);
			expect(Math.min(...faults.budgets)).toBeGreaterThan(30_000);
			expect(git('worktree', 'list', '--porcelain')).toBe(initial);
			expect(readdirSync(home)).toEqual(['repo']);
		} finally {
			faults.paths = [];
			faults.budgets = [];
			faults.add = [];
			rmSync(home, { recursive: true, force: true });
		}
	}
);

test('preserves the primary error even when removal fails', async () => {
	const { home, candidate } = snapshotFixture();
	try {
		faults.remove = true;
		const error = new Error('check interrupted');
		await expect(
			inCheckWorktree(candidate, home, async () => {
				throw error;
			})
		).rejects.toBe(error);
	} finally {
		faults.remove = false;
		rmSync(home, { recursive: true, force: true });
	}
});

test('reclaims a departed worker checkout while preserving active and unowned siblings', async () => {
	const { home, candidate, git } = snapshotFixture();
	try {
		const script = `import { inCheckWorktree } from ${JSON.stringify(resolve('scripts/shared-checks/checkGit.ts'))};
				await inCheckWorktree(${JSON.stringify(candidate)}, ${JSON.stringify(home)}, async dir => {
					console.log(dir);
					process.exit(0);
				});`;
		const stale = execFileSync('bun', ['-e', script], { encoding: 'utf8' }).trim();
		expect(existsSync(join(stale, '.git'))).toBe(true);
		const sibling = mkdtempSync(join(home, 'snapshot-'));
		const other = join(sibling, 'checkout');
		git('worktree', 'add', '--quiet', '--detach', other, 'HEAD');
		writeFileSync(join(other, 'keep'), 'keep');
		symlinkSync(sibling, join(home, 'snapshot-ABC123'));
		await inCheckWorktree(candidate, home, async (live) => {
			await inCheckWorktree(candidate, home, async () => {
				expect(existsSync(join(live, '.git'))).toBe(true);
				expect(existsSync(join(other, 'keep'))).toBe(true);
				expect(existsSync(join(home, 'snapshot-ABC123'))).toBe(true);
				expect(existsSync(stale)).toBe(false);
				expect(git('worktree', 'list', '--porcelain')).not.toContain(stale);
			});
		});
	} finally {
		rmSync(home, { recursive: true, force: true });
	}
});
