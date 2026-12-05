import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, writeFileSync, readFileSync, realpathSync } from 'node:fs';
import { join } from 'node:path';
import { expect } from 'vitest';
import { withTempDir } from './temporary';
import { isBoundFixture, writeLandingCheckFixture } from './trackerLandingCheckFixtures';
import {
	fixtureConfig,
	fixtureTrackerJson,
	freeTrackerPorts,
	loopback,
	startTrackerFixture,
	trackerFixtureEnv,
	trackerFixtureFiles,
	writeTrackerFixture
} from './trackerNodeProcess';

const stackBranch = 'codex/parent-studio-mock';
const githubFixture = `#!/bin/sh
set -eu
test "$1" = pr
case "$2" in
 view)
   head=$(git rev-parse refs/remotes/origin/${stackBranch})
   state=OPEN
   merger=null
   if test -f "$FIXTURE_REPO/merged"; then
     state=MERGED
     merger=$(printf '{"oid":"%s"}' "$(cat "$FIXTURE_REPO/merged")")
   fi
   printf '{"baseRefName":"%s","headRefName":"${stackBranch}","headRefOid":"%s","isCrossRepository":false,"isDraft":%s,"closingIssuesReferences":[],"state":"%s","mergeCommit":%s}' "$FIXTURE_BASE" "$head" "$FIXTURE_DRAFT" "$state" "$merger"
   ;;
 merge)
   test "$3" = 7 && test "$4" = --repo && test "$5" = "$FIXTURE_SLUG" && test "$6" = --squash && test "$7" = --match-head-commit
   head=$(git rev-parse refs/remotes/origin/${stackBranch})
   test "$8" = "$head"
   git -C "$FIXTURE_REPO/publisher" fetch origin >/dev/null
   git -C "$FIXTURE_REPO/publisher" merge --squash origin/${stackBranch} >/dev/null
   git -C "$FIXTURE_REPO/publisher" commit -qm landed
   git -C "$FIXTURE_REPO/publisher" push origin dev >/dev/null
   git -C "$FIXTURE_REPO/publisher" rev-parse HEAD > "$FIXTURE_REPO/merged"
   ;;
 *) exit 2;;
esac
`;

function prepare(root: string, repo: string) {
	const cwd = join(root, 'author'),
		publisher = join(root, 'publisher'),
		bare = join(root, 'origin.git');
	const bin = join(root, 'bin');
	for (const path of [cwd, publisher, bin]) mkdirSync(path);
	const git = (dir: string, ...args: string[]) =>
		execFileSync('/usr/bin/git', ['-C', dir, ...args], {
			encoding: 'utf8',
			stdio: ['ignore', 'pipe', 'pipe']
		}).trim();
	git(root, 'init', '-q', '--bare', '--initial-branch=dev', bare);
	for (const dir of [cwd, publisher]) {
		git(dir, 'init', '-q', '--initial-branch=dev');
		git(dir, 'config', 'user.name', 'Fixture');
		git(dir, 'config', 'user.email', 'fixture@example.invalid');
		git(dir, 'remote', 'add', 'origin', bare);
	}
	writeLandingCheckFixture(cwd, bin, repo);
	git(cwd, 'add', '.');
	git(cwd, 'commit', '-qm', 'initial');
	git(cwd, 'push', '-u', 'origin', 'dev');
	git(cwd, 'push', 'origin', 'dev:main');
	const main = git(cwd, 'rev-parse', 'HEAD');
	git(publisher, 'pull', 'origin', 'dev');
	git(cwd, 'switch', '-qc', stackBranch);
	writeFileSync(join(cwd, 'feature.txt'), 'change');
	git(cwd, 'add', '.');
	git(cwd, 'commit', '-qm', 'feature');
	git(cwd, 'push', '-u', 'origin', stackBranch);
	const initial = git(cwd, 'rev-parse', 'HEAD');
	writeFileSync(join(publisher, 'sibling.txt'), 'newer sibling');
	git(publisher, 'add', '.');
	git(publisher, 'commit', '-qm', 'sibling');
	git(publisher, 'push', '-u', 'origin', 'dev');
	const base = git(publisher, 'rev-parse', 'HEAD');
	if (isBoundFixture(repo)) {
		git(cwd, 'remote', 'set-url', 'origin', 'https://github.com/' + repo);
		git(cwd, 'config', 'url.' + bare + '.insteadOf', 'https://github.com/' + repo);
	}
	// Only origin discovery and GitHub PR transport are substituted. All Git writes stay in the fixture.
	writeFileSync(
		join(bin, 'git'),
		'#!/bin/sh\nif test "$1" = remote && test "$2" = get-url; then echo "https://github.com/$FIXTURE_SLUG"; else exec /usr/bin/git "$@"; fi\n',
		{ mode: 0o700 }
	);
	writeFileSync(join(bin, 'gh'), githubFixture, { mode: 0o700 });
	return { cwd, bin, initial, main, base, git, repo };
}

export async function proveTrackerLandingCli(repo: string) {
	await withTempDir('hnt-landing-', async (temporary) => {
		const root = realpathSync(temporary);
		trackerFixtureFiles(root);
		const [api, sync, spokeApi] = await freeTrackerPorts(3);
		const hub = writeTrackerFixture(root, {
			...fixtureConfig(root, 'synthetic-hub', api),
			role: 'hub',
			syncPort: sync
		});
		const checkout = prepare(root, repo);
		const spoke = writeTrackerFixture(root, {
			...fixtureConfig(root, 'synthetic-spoke', spokeApi),
			role: 'spoke',
			upstream: { url: loopback(sync) }
		});
		const server = await startTrackerFixture(hub);
		let remote: Awaited<ReturnType<typeof startTrackerFixture>> | undefined;
		try {
			const { id } = await fixtureTrackerJson(hub, [
				'add',
				'Synthetic isolated landing',
				'--later'
			]);
			remote = await startTrackerFixture(spoke);
			await expect
				.poll(
					async () =>
						(await fixtureTrackerJson(spoke, ['list'])).some(
							(item: { id: string }) => item.id === id
						),
					{ timeout: 8000 }
				)
				.toBe(true);
			const land = (extra?: string[], isDraft = false, base = 'dev') =>
				runLanding(spoke, { root, checkout, id, isDraft, base }, extra);
			expect(land(['--reconcile']).stderr).toContain(
				'No pending merge for this item on this computer'
			);
			expect(land([], true).stderr).toContain('PR is a draft');
			expect(land([], false, 'main').stderr).toContain(
				'PR must target the repository default branch dev'
			);
			expect(existsSync(join(root, 'check.json'))).toBe(false);
			if (isBoundFixture(repo)) assertFailedSmoke(root, repo, land);
			const output = land();
			expect(output.stderr).toBe('');
			expect(output.status).toBe(0);
			assertLandingResult(root, checkout, output.stdout);
		} finally {
			await remote?.stop();
			await server.stop();
		}
	});
}

function assertFailedSmoke(root: string, repo: string, land: () => { stderr: string }) {
	expect(land().stderr).toContain(repo.split('/')[1] + ':smoke failed');
	expect(existsSync(join(root, 'merged'))).toBe(false);
	writeFileSync(join(root, 'pass-smoke'), '');
}

function assertLandingResult(root: string, checkout: ReturnType<typeof prepare>, stdout: string) {
	const check = JSON.parse(readFileSync(join(root, 'check.json'), 'utf8'));
	const merged = readFileSync(join(root, 'merged'), 'utf8').trim();
	expect(stdout).toContain(merged);
	expect(checkout.git(checkout.cwd, 'rev-parse', 'origin/dev')).toBe(merged);
	expect(checkout.git(checkout.cwd, 'rev-parse', 'origin/main')).toBe(checkout.main);
	expect(check.commit).not.toBe(checkout.initial);
	expect(check.base).toBe(checkout.base);
	expect(checkout.git(checkout.cwd, 'rev-parse', merged + '^')).toBe(check.base);
	expect(checkout.git(checkout.cwd, 'rev-parse', merged + '^{tree}')).toBe(check.tree);
}

function runLanding(
	spoke: Parameters<typeof trackerFixtureEnv>[0],
	{
		root,
		checkout,
		id,
		isDraft,
		base
	}: {
		root: string;
		checkout: ReturnType<typeof prepare>;
		id: string;
		isDraft: boolean;
		base: string;
	},
	extra: string[] = []
) {
	const env = trackerFixtureEnv(spoke);
	return spawnSync(env.HARNESS_EXECUTABLE, ['tracker', 'land', id, '7', ...extra], {
		cwd: checkout.cwd,
		env: {
			...env,
			PATH: checkout.bin + ':' + env.PATH,
			FIXTURE_REPO: root,
			FIXTURE_BASE: base,
			FIXTURE_SLUG: checkout.repo,
			FIXTURE_DRAFT: String(isDraft)
		},
		encoding: 'utf8',
		timeout: 30000,
		stdio: ['ignore', 'pipe', 'pipe']
	});
}
