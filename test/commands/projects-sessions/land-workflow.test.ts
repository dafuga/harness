import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, expect, test, vi } from 'vitest';
import { LandCommand } from '../../../src/commands/projects-sessions/LandCommand';
import { createLandGitAdapter } from '../../../src/workflows/projects-sessions/land-pull-request/landGitAdapter';
import {
	createLandUnitAdapter,
	readBranchLastTested
} from '../../../src/workflows/projects-sessions/land-pull-request/landUnitRunner';

const createdDirs: string[] = [];

afterEach(() => {
	vi.restoreAllMocks();
	vi.unstubAllEnvs();
	while (createdDirs.length) rmSync(createdDirs.pop()!, { recursive: true, force: true });
});

function git(cwd: string, ...args: string[]): string {
	return execFileSync('/usr/bin/git', ['-C', cwd, ...args], {
		encoding: 'utf8',
		stdio: ['ignore', 'pipe', 'pipe']
	}).trim();
}

function setupRepoFixture() {
	const root = mkdtempSync(join(tmpdir(), 'harness-land-e2e-'));
	createdDirs.push(root);
	const bare = join(root, 'origin.git');
	const author = join(root, 'author');
	const publisher = join(root, 'publisher');
	const bin = join(root, 'bin');
	for (const dir of [author, publisher, bin]) mkdirSync(dir, { recursive: true });
	git(root, 'init', '-q', '--bare', '--initial-branch=main', bare);
	for (const dir of [author, publisher]) {
		git(dir, 'init', '-q', '--initial-branch=main');
		git(dir, 'config', 'user.name', 'Fixture Author');
		git(dir, 'config', 'user.email', 'fixture@example.invalid');
		git(dir, 'remote', 'add', 'origin', bare);
	}
	mkdirSync(join(author, 'src/cli'), { recursive: true });
	writeFileSync(join(author, 'src/cli/index.ts'), fakeUnitEngineScript());
	writeFileSync(join(author, 'base.txt'), 'initial\n');
	git(author, 'add', '.');
	git(author, 'commit', '-qm', 'initial');
	git(author, 'push', '-u', 'origin', 'main');
	git(publisher, 'pull', 'origin', 'main');

	// PR #7 branch with a real change while main moves ahead.
	git(author, 'switch', '-qc', 'feat/small-pr');
	writeFileSync(join(author, 'feature.txt'), 'from pr 7\n');
	git(author, 'add', '.');
	git(author, 'commit', '-qm', 'feat: small pr 7');
	git(author, 'push', '-u', 'origin', 'feat/small-pr');
	git(author, 'switch', '-q', 'main');

	// Advance main so harness land must rebase PR #7 cleanly from a separate checkout.
	writeFileSync(join(publisher, 'main-advance.txt'), 'main moved\n');
	git(publisher, 'add', '.');
	git(publisher, 'commit', '-qm', 'chore: advance main');
	git(publisher, 'push', 'origin', 'main');

	// PR #8 branch for --skip-tests proof.
	git(author, 'pull', 'origin', 'main');
	git(author, 'switch', '-qc', 'feat/skip-pr');
	writeFileSync(join(author, 'skip.txt'), 'from pr 8\n');
	git(author, 'add', '.');
	git(author, 'commit', '-qm', 'feat: skip pr 8');
	git(author, 'push', '-u', 'origin', 'feat/skip-pr');
	git(author, 'switch', '-q', 'main');

	writeFileSync(
		join(bin, 'git'),
		'#!/bin/sh\nif test "$1" = remote && test "$2" = get-url; then echo https://github.com/fixture/harness; else exec /usr/bin/git "$@"; fi\n',
		{ mode: 0o700 }
	);
	writeFileSync(join(bin, 'gh'), fakeGhScript(), { mode: 0o700 });
	return { root, author, publisher, bin };
}

function fakeUnitEngineScript(): string {
	return `import { execFileSync } from 'node:child_process';
import { existsSync, appendFileSync } from 'node:fs';
const args = process.argv.slice(2);
if (args[0] !== 'test' || args[1] !== 'units') process.exit(2);
const head = execFileSync('/usr/bin/git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim();
const tree = execFileSync('/usr/bin/git', ['rev-parse', 'HEAD^{tree}'], { encoding: 'utf8' }).trim();
const baseIdx = args.indexOf('--base');
const base = baseIdx >= 0 ? args[baseIdx + 1] : undefined;
if (args.includes('--list')) {
  console.log(JSON.stringify(['unit.fixture']));
  process.exit(0);
}
appendFileSync(process.env.FIXTURE_ROOT + '/unit-runs.log', JSON.stringify({ head, base }) + '\\n');
const failing = existsSync(process.env.FIXTURE_ROOT + '/fail-units');
const rows = failing
  ? [{ id: 'unit.fixture', elapsedMs: 12, error: 'synthetic unit failure' }]
  : [{ id: 'unit.fixture', elapsedMs: 12 }];
console.log(JSON.stringify({ head, tree, base, passed: !failing, completed: !failing, total: 1, cached: 0, elapsedMs: 15, rows }));
process.exit(failing ? 1 : 0);
`;
}

function fakeGhScript(): string {
	return `#!/bin/sh
set -eu
test "$1" = pr
cmd="$2"
num="$3"
branch="feat/small-pr"
if test "$num" = "8"; then branch="feat/skip-pr"; fi
case "$cmd" in
  view)
    head=$(git -C "$FIXTURE_ROOT/origin.git" rev-parse "refs/heads/$branch")
    state="OPEN"
    merge="null"
    if test -f "$FIXTURE_ROOT/merged-$num"; then
      state="MERGED"
      merge=$(printf '{"oid":"%s"}' "$(cat "$FIXTURE_ROOT/merged-$num")")
    fi
    printf '{"number":%s,"title":"PR %s","state":"%s","isDraft":false,"baseRefName":"main","headRefName":"%s","headRefOid":"%s","isCrossRepository":false,"mergeCommit":%s}' "$num" "$num" "$state" "$branch" "$head" "$merge"
    ;;
  merge)
    expected="$8"
    actual=$(git -C "$FIXTURE_ROOT/origin.git" rev-parse "refs/heads/$branch")
    test "$expected" = "$actual"
    git -C "$FIXTURE_ROOT/publisher" fetch origin >/dev/null
    git -C "$FIXTURE_ROOT/publisher" merge --squash "origin/$branch" >/dev/null
    git -C "$FIXTURE_ROOT/publisher" commit -qm "squash PR $num"
    git -C "$FIXTURE_ROOT/publisher" push origin main >/dev/null
    git -C "$FIXTURE_ROOT/publisher" rev-parse HEAD > "$FIXTURE_ROOT/merged-$num"
    ;;
  *) exit 2 ;;
esac
`;
}

test('harness land rebases in an isolated worktree, tests affected units, merges PR #7, and skips tests for PR #8', async () => {
	const fixture = setupRepoFixture();
	vi.stubEnv('PATH', `${fixture.bin}:${process.env.PATH ?? ''}`);
	vi.stubEnv('FIXTURE_ROOT', fixture.root);
	const log = vi.spyOn(console, 'log').mockImplementation(() => {});
	const err = vi.spyOn(console, 'error').mockImplementation(() => {});
	const notes: Array<{ item: string; text: string }> = [];
	const deps = () => ({
		git: createLandGitAdapter(fixture.author),
		units: createLandUnitAdapter(),
		tracker: {
			postNote: async (item: string, text: string) => {
				notes.push({ item, text });
				return true;
			}
		}
	});

	// 1. Failing units block merge and post failing unit + diff to tracker.
	writeFileSync(join(fixture.root, 'fail-units'), '');
	expect(await new LandCommand().run('7', { item: 'item7' }, deps())).toBe(1);
	expect(existsSync(join(fixture.root, 'merged-7'))).toBe(false);
	expect(notes.at(-1)?.text).toContain('synthetic unit failure');
	expect(notes.at(-1)?.text).toContain('feature.txt');
	rmSync(join(fixture.root, 'fail-units'));

	// 2. Green units rebase PR #7, squash-merge, advance main's last tested commit, and post tracker note.
	expect(await new LandCommand().run('7', { item: 'item7', json: true }, deps())).toBe(0);
	const merged7 = readFileSync(join(fixture.root, 'merged-7'), 'utf8').trim();
	const gitCommon = join(fixture.author, '.git');
	expect(readBranchLastTested(gitCommon, 'main')).toBe(merged7);
	expect(notes.at(-1)?.text).toContain(merged7.slice(0, 7));
	expect(JSON.parse(String(log.mock.calls.at(-1)?.[0]))).toMatchObject({
		status: 'merged',
		pr: 7,
		rebased: true,
		mergeSha: merged7,
		historyUpdated: true
	});

	// 3. --skip-tests merges PR #8 without running units and leaves main's last tested commit at merged7.
	const runsBefore = readFileSync(join(fixture.root, 'unit-runs.log'), 'utf8')
		.trim()
		.split('\n').length;
	expect(
		await new LandCommand().run(
			'8',
			{ item: 'item8', skipTests: true, by: 'Neon', json: true },
			deps()
		)
	).toBe(0);
	const runsAfter = readFileSync(join(fixture.root, 'unit-runs.log'), 'utf8')
		.trim()
		.split('\n').length;
	expect(runsAfter).toBe(runsBefore);
	expect(readBranchLastTested(gitCommon, 'main')).toBe(merged7);
	expect(notes.at(-1)?.text).toContain('tests skipped by Neon');
	expect(err.mock.calls.length).toBeGreaterThanOrEqual(1);
});
