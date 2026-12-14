import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, writeFileSync, readFileSync, realpathSync } from 'node:fs';
import { join } from 'node:path';
import { expect } from 'vitest';
import { withTempDir } from './temporary';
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
   test "$3" = 7 && test "$4" = --repo && test "$5" = fixture/project && test "$6" = --squash && test "$7" = --match-head-commit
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

const checkFixture = `import {execFileSync} from 'node:child_process';
import {writeFileSync} from 'node:fs';
const git=(...args)=>execFileSync('/usr/bin/git',args,{encoding:'utf8'}).trim();
const [itemFlag,item,commitFlag,sha,exact,json]=process.argv.slice(2);
if (itemFlag!=='--item'||!item||commitFlag!=='--commit'||sha!==git('rev-parse','HEAD')||exact!=='--exact'||json!=='--json') process.exit(3);
const checks=[{id:'fixture'}];
if(process.env.FIXTURE_GATE==='passed') checks.push({id:'test-factory:FixtureFactory:mock'});
const result={schemaVersion:1,status:'passed',mode:'focused',checks,commit:sha,testedCommit:sha,base:git('rev-parse','origin/dev'),tree:git('rev-parse','HEAD^{tree}')};
writeFileSync(process.env.FIXTURE_REPO+'/check.json',JSON.stringify(result));
console.log(JSON.stringify(result));`;

function prepare(root: string) {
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
	mkdirSync(join(cwd, 'scripts'));
	writeFileSync(
		join(cwd, 'package.json'),
		JSON.stringify({ scripts: { check: 'bun scripts/shared-checks.ts' } })
	);
	writeFileSync(join(cwd, 'scripts', 'shared-checks.ts'), checkFixture);
	git(cwd, 'add', '.');
	git(cwd, 'commit', '-qm', 'initial');
	git(cwd, 'push', '-u', 'origin', 'dev');
	git(cwd, 'push', 'origin', 'dev:main');
	const main = git(cwd, 'rev-parse', 'HEAD');
	git(publisher, 'pull', 'origin', 'dev');
	git(cwd, 'switch', '-qc', stackBranch);
	const factory = join(cwd, 'designs/factories/FixtureFactory');
	mkdirSync(factory, { recursive: true });
	writeFileSync(join(factory, 'factory.json'), '{"name":"FixtureFactory"}');
	git(cwd, 'add', '.');
	git(cwd, 'commit', '-qm', 'feature');
	git(cwd, 'push', '-u', 'origin', stackBranch);
	const initial = git(cwd, 'rev-parse', 'HEAD');
	writeFileSync(join(publisher, 'sibling.txt'), 'newer sibling');
	git(publisher, 'add', '.');
	git(publisher, 'commit', '-qm', 'sibling');
	git(publisher, 'push', '-u', 'origin', 'dev');
	const base = git(publisher, 'rev-parse', 'HEAD');
	// Only origin discovery and GitHub PR transport are substituted. All Git writes stay in the fixture.
	writeFileSync(
		join(bin, 'git'),
		'#!/bin/sh\nif test "$1" = remote && test "$2" = get-url; then echo https://github.com/fixture/project; else exec /usr/bin/git "$@"; fi\n',
		{ mode: 0o700 }
	);
	writeFileSync(join(bin, 'gh'), githubFixture, { mode: 0o700 });
	return { cwd, bin, initial, main, base, git };
}

export async function proveTrackerLandingCli() {
	await withTempDir('hnt-landing-', async (temporary) => {
		const root = realpathSync(temporary);
		trackerFixtureFiles(root);
		const [api, sync, spokeApi] = await freeTrackerPorts(3);
		const hub = writeTrackerFixture(root, {
			...fixtureConfig(root, 'synthetic-hub', api),
			role: 'hub',
			syncPort: sync
		});
		const checkout = prepare(root);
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
			await waitForItem(spoke, id);
			const land = (extra?: string[], isDraft = false, base = 'dev', gate = 'missing') =>
				runLanding(spoke, { root, checkout, id, isDraft, base, gate }, extra);
			expect(land(['--reconcile']).stderr).toContain(
				'No pending merge for this item on this computer'
			);
			expect(land([], true).stderr).toContain('PR is a draft');
			expect(land([], false, 'main').stderr).toContain(
				'PR must target the repository default branch dev'
			);
			expect(existsSync(join(root, 'check.json'))).toBe(false);
			const refused = land();
			expect(refused.status).toBe(1);
			expect(refused.stderr).toContain('Passing TestFactory receipt required for FixtureFactory');
			expect(existsSync(join(root, 'merged'))).toBe(false);
			const output = land([], false, 'dev', 'passed');
			expect(output.stderr).toBe('');
			expect(output.status).toBe(0);
			const check = assertLandingResult(root, checkout, output.stdout);
			const item = await fixtureTrackerJson(spoke, ['show', id]);
			expect(JSON.stringify(item)).toContain(
				`PR #7 passed TestFactory at head ${check.commit} (base ${check.base}, tree ${check.tree}). Checks: test-factory:FixtureFactory:mock`
			);
		} finally {
			await remote?.stop();
			await server.stop();
		}
	});
}

async function waitForItem(spoke: Parameters<typeof fixtureTrackerJson>[0], id: string) {
	await expect
		.poll(
			async () =>
				(await fixtureTrackerJson(spoke, ['list'])).some((item: { id: string }) => item.id === id),
			{ timeout: 8000 }
		)
		.toBe(true);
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
	return check;
}

function runLanding(
	spoke: Parameters<typeof trackerFixtureEnv>[0],
	{
		root,
		checkout,
		id,
		isDraft,
		base,
		gate
	}: {
		root: string;
		checkout: ReturnType<typeof prepare>;
		id: string;
		isDraft: boolean;
		base: string;
		gate: string;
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
			FIXTURE_DRAFT: String(isDraft),
			FIXTURE_GATE: gate
		},
		encoding: 'utf8',
		timeout: 30000,
		stdio: ['ignore', 'pipe', 'pipe']
	});
}
