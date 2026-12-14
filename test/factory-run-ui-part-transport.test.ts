import { execFileSync } from 'node:child_process';
import { chmodSync, existsSync, mkdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import {
	verifyUiPartProof,
	UI_PART_REMOTE_RUNNER,
	UI_PART_TRANSPORT_HOST
} from '../src/commands/development-tooling/factory-command/factoryRunUiPartTransport';
import {
	buildUiPartTransportPlan,
	disposeUiPartStage,
	stageUiPartBundle
} from '../src/commands/development-tooling/factory-command/factoryRunUiPartTransportPlan';
import { executeUiPartTransport } from '../src/commands/development-tooling/factory-command/factoryRunUiPartTransportExecute';
import {
	codeFor,
	digestOf,
	tamperCases,
	transportFiles,
	transportFixture,
	transportFooterPath,
	transportPlanCommit,
	transportPlanSha256,
	transportTarget
} from './support/uiPartTransportFixture';
import { createTempDirectory } from './support/temporary';

const failed = { code: 'UI_PART_TRANSPORT_FAILED' };
let home: string;
beforeEach(async () => {
	home = await createTempDirectory('ui-part-transport-home-');
});
afterEach(() => {
	rmSync(home, { recursive: true, force: true });
});
const stageOf = () => join(home, 'harness-ui-part-transport-fake1');

test('verifyUiPartProof recomputes deterministic proof hashes', () => {
	const input = transportFixture();
	const manifest = verifyUiPartProof(input);
	const codeSha256 = digestOf(input['ui-part-code']);
	expect(manifest).toMatchObject({
		version: 1,
		host: 'test-render-worker',
		runId: 'part-' + codeSha256.slice(0, 12),
		part: 'Header',
		target: transportTarget,
		planCommit: transportPlanCommit,
		planSha256: transportPlanSha256,
		codeSha256,
		rowSha256: digestOf(JSON.stringify(input['judge-rows'][0]))
	});
	expect(manifest.files).toEqual([
		{
			path: transportTarget,
			sha256: digestOf(transportFiles[1].content),
			bytes: Buffer.byteLength(transportFiles[1].content)
		},
		{
			path: transportFooterPath,
			sha256: digestOf(transportFiles[0].content),
			bytes: Buffer.byteLength(transportFiles[0].content)
		}
	]);
	expect(verifyUiPartProof(transportFixture())).toEqual(manifest);
});

test.each(tamperCases)('verifyUiPartProof rejects %s', (_name, mutate) => {
	const input = transportFixture();
	mutate(input);
	expect(() => verifyUiPartProof(input)).toThrowError(expect.objectContaining(failed));
});

test('buildUiPartTransportPlan pins host and fixed argv templates', () => {
	const localRepoRoot = join(home, 'build-repo');
	const plan = buildUiPartTransportPlan(transportFixture(), {
		stageDir: stageOf(),
		localRepoRoot
	});
	const prefix = ['tracker', 'host-work', 'ssh', UI_PART_TRANSPORT_HOST, '--'];
	expect(plan.steps.map((s) => s.id)).toEqual([
		'mkdir-remote',
		'push-plan-commit',
		'push-bundle',
		'run-remote',
		'fetch-result',
		'cleanup-remote'
	]);
	for (const step of plan.steps) {
		expect(step.argv.slice(0, 5)).toEqual(prefix);
		expect(step.argv).not.toContain('--delete');
		expect(step.argv).not.toContain('--force');
		expect(step.argv).not.toContain('-f');
	}
	const stage = `.cache/harness-ui-part-transport/${plan.manifest.runId}`;
	const planRef = `refs/harness/ui-plans/${plan.manifest.runId}`;
	const byId = new Map(plan.steps.map((s) => [s.id, s.argv]));
	expect(byId.get('mkdir-remote')!.at(-1)).toBe(
		`mkdir -p "$HOME/${stage}" && (git -C "$HOME/projects/harness" cat-file -e '${transportPlanCommit}'^{commit} 2>/dev/null && git -C "$HOME/projects/harness" -c core.hooksPath=/dev/null update-ref '${planRef}' '${transportPlanCommit}' && echo HARNESS_PLAN_COMMIT_PRESENT=1 || echo HARNESS_PLAN_COMMIT_PRESENT=0)`
	);
	expect(byId.get('push-plan-commit')!.slice(5)).toEqual([
		'git',
		'-C',
		localRepoRoot,
		'-c',
		'core.hooksPath=/dev/null',
		'-c',
		'core.sshCommand=ssh -o BatchMode=yes -o ConnectTimeout=5',
		'push',
		'--no-verify',
		'--receive-pack=git -c core.hooksPath=/dev/null receive-pack',
		'--',
		`${UI_PART_TRANSPORT_HOST}:projects/harness`,
		`${transportPlanCommit}:${planRef}`
	]);
	expect(byId.get('cleanup-remote')!.at(-1)).toBe(
		`(git -C "$HOME/projects/harness" -c core.hooksPath=/dev/null show-ref --verify --quiet '${planRef}' && git -C "$HOME/projects/harness" -c core.hooksPath=/dev/null update-ref -d '${planRef}' || true) && case "$HOME/${stage}" in "$HOME/.cache/harness-ui-part-transport/part-"*) [ ! -L "$HOME/${stage}" ] && rm -rf -- "$HOME/${stage}" ;; *) exit 6 ;; esac`
	);
	expect(byId.get('fetch-result')).toContain('rsync');
	expect(byId.get('fetch-result')).toContain('-rt');
	expect(byId.get('run-remote')!.at(-1)).toBe(
		`cd "$HOME/projects/harness" && export PATH="$HOME/.bun/bin:/opt/homebrew/bin:$PATH" && bun '${UI_PART_REMOTE_RUNNER}'` +
			` --stage "$HOME/${stage}" --plan-commit '${transportPlanCommit}' --part 'Header' --target '${transportTarget}'`
	);
	expect(
		buildUiPartTransportPlan(transportFixture(), { stageDir: stageOf(), localRepoRoot })
	).toEqual(plan);
});

test('refuses unsafe remote repo dirs and local repo roots', () => {
	for (const remoteRepoDir of ['../etc', '/abs/path', 'a/../b', 'a b', 'a;b', 'a$(x)'])
		expect(() =>
			buildUiPartTransportPlan(transportFixture(), { stageDir: stageOf(), remoteRepoDir })
		).toThrowError(expect.objectContaining(failed));
	for (const localRepoRoot of ['relative/repo', '/', '/tmp/bad\nrepo'])
		expect(() =>
			buildUiPartTransportPlan(transportFixture(), { stageDir: stageOf(), localRepoRoot })
		).toThrowError(expect.objectContaining(failed));
});

test('push-plan-commit ships exact commit to bare repo with hooks off and cleanup removes ref', () => {
	const src = join(home, 'src-repo');
	const bare = join(home, 'bare-remote.git');
	mkdirSync(src, { recursive: true });
	const runGit = (cwd: string, args: string[]) =>
		execFileSync('git', args, { cwd, encoding: 'utf8' }).trim();
	runGit(src, ['init', '-q']);
	runGit(src, ['config', 'user.email', 'test@example.invalid']);
	runGit(src, ['config', 'user.name', 'Test']);
	writeFileSync(join(src, 'plan.txt'), 'pinned\n');
	runGit(src, ['add', 'plan.txt']);
	runGit(src, ['commit', '-qm', 'pin']);
	const planCommit = runGit(src, ['rev-parse', 'HEAD']);
	const prePush = join(src, '.git', 'hooks', 'pre-push');
	writeFileSync(prePush, '#!/bin/sh\nexit 1\n');
	chmodSync(prePush, 0o755);

	execFileSync('git', ['init', '-q', '--bare', bare]);
	const preReceive = join(bare, 'hooks', 'pre-receive');
	writeFileSync(preReceive, '#!/bin/sh\nexit 1\n');
	chmodSync(preReceive, 0o755);

	const plan = buildUiPartTransportPlan(
		{ ...transportFixture(), planCommit },
		{ stageDir: stageOf(), localRepoRoot: src }
	);
	const pushArgs = plan.steps
		.find((s) => s.id === 'push-plan-commit')!
		.argv.slice(6)
		.map((arg) => (arg === `${UI_PART_TRANSPORT_HOST}:projects/harness` ? bare : arg));
	execFileSync('git', pushArgs);
	const planRef = `refs/harness/ui-plans/${plan.manifest.runId}`;
	expect(runGit(bare, ['rev-parse', '--verify', planRef])).toBe(planCommit);
	expect(runGit(bare, ['for-each-ref', '--format=%(refname)', 'refs/heads'])).toBe('');

	const cleanupCmd = plan.steps.find((s) => s.id === 'cleanup-remote')!.argv.at(-1)!;
	expect(cleanupCmd).toContain(`update-ref -d '${planRef}'`);
	runGit(bare, ['-c', 'core.hooksPath=/dev/null', 'update-ref', '-d', planRef]);
	expect(runGit(bare, ['for-each-ref', '--format=%(refname)', 'refs/harness/ui-plans'])).toBe('');
});

test('commandCommit pin embeds an immediate remote HEAD parity check in mkdir-remote', () => {
	const commandCommit = 'f'.repeat(40);
	const plan = buildUiPartTransportPlan(transportFixture(), {
		stageDir: stageOf(),
		localRepoRoot: join(home, 'build-repo'),
		commandCommit
	});
	const mkdirCmd = plan.steps[0].argv.at(-1)!;
	expect(mkdirCmd).toContain(`git -C "$HOME/projects/harness" rev-parse HEAD`);
	expect(mkdirCmd).toContain(`'${commandCommit}'`);
	expect(mkdirCmd).toContain('Command commit mismatch:');
	expect(mkdirCmd).toContain('mkdir -p');
	expect(() =>
		buildUiPartTransportPlan(transportFixture(), {
			stageDir: stageOf(),
			commandCommit: 'not-a-sha'
		})
	).toThrowError(expect.objectContaining(failed));
});

function plantSiblings() {
	const entries = [
		[join(home, 'keep.txt'), 'home sibling'],
		[join(home, 'projects', 'harness', 'src', 'keep.ts'), 'repo sibling'],
		[join(home, '.cache', 'other', 'keep.txt'), 'cache sibling']
	] as const;
	for (const [path, text] of entries) {
		mkdirSync(join(path, '..'), { recursive: true });
		writeFileSync(path, text);
	}
	return entries;
}
const png = Buffer.from('fake-png-bytes');
function fakeRunner(
	manifest: ReturnType<typeof verifyUiPartProof>,
	stageDir: string,
	tamper?: string
) {
	const calls: string[][] = [];
	const run = vi.fn(async (argv: string[]) => {
		calls.push([...argv]);
		if (argv.some((a) => a.includes('/out/'))) {
			const dir = join(stageDir, 'returned', 'part-AbC123');
			mkdirSync(dir, { recursive: true });
			for (const w of [1440, 390]) writeFileSync(join(dir, `${w}.png`), png);
			const shot = (width: number) => ({
				path: `part-AbC123/${width}.png`,
				width,
				height: 844,
				sha256: tamper === 'png' && width === 390 ? 'c'.repeat(64) : digestOf(png)
			});
			const proof = {
				ok: true,
				passed: true,
				part: manifest.part,
				target: manifest.target,
				planSha256: manifest.planSha256,
				codeSha256: manifest.codeSha256,
				rowSha256: manifest.rowSha256,
				screenshots: [shot(1440), shot(390)]
			};
			if (tamper === 'proof') proof.codeSha256 = 'c'.repeat(64);
			writeFileSync(join(stageDir, 'returned', 'result.json'), JSON.stringify(proof));
		}
		return { exitCode: 0, stdout: '', stderr: '' };
	});
	return { run, calls };
}

test('stage + execute: siblings survive, argv equal, proof verified', async () => {
	const siblings = plantSiblings();
	const staged = stageUiPartBundle(transportFixture(), { stageDir: stageOf() });
	expect(readFileSync(join(staged.stageDir, 'bundle.json'), 'utf8')).toBe(codeFor(transportFiles));
	const { run, calls } = fakeRunner(staged.manifest, staged.stageDir);
	const outcome = await executeUiPartTransport(staged.plan, run, { env: {} });
	expect(calls).toEqual(staged.plan.steps.map((s) => s.argv));
	expect(outcome.proof['codeSha256']).toBe(staged.manifest.codeSha256);
	disposeUiPartStage(staged.stageDir);
	expect(existsSync(staged.stageDir)).toBe(false);
	for (const [path, text] of siblings) expect(readFileSync(path, 'utf8')).toBe(text);
});

test('execute refuses without runner, key, or on tampered plan/proof', async () => {
	const staged = stageUiPartBundle(transportFixture(), { stageDir: stageOf() });
	const good = fakeRunner(staged.manifest, staged.stageDir);
	await expect(executeUiPartTransport(staged.plan)).rejects.toThrow(/dry-run only/);
	await expect(
		executeUiPartTransport(staged.plan, good.run, { env: { META_API_KEY: 'x' } })
	).rejects.toThrow(/META_API_KEY/);
	expect(good.run).not.toHaveBeenCalled();
	const tampered = JSON.parse(JSON.stringify(staged.plan)) as typeof staged.plan;
	tampered.steps[0].argv[3] = 'evil.example';
	await expect(executeUiPartTransport(tampered, good.run, { env: {} })).rejects.toThrow(/host/i);
	expect(good.run).not.toHaveBeenCalled();
	const badProof = fakeRunner(staged.manifest, staged.stageDir, 'proof');
	await expect(executeUiPartTransport(staged.plan, badProof.run, { env: {} })).rejects.toThrow(
		/mismatch/
	);
	const badPng = fakeRunner(staged.manifest, staged.stageDir, 'png');
	await expect(executeUiPartTransport(staged.plan, badPng.run, { env: {} })).rejects.toThrow(
		/digest/
	);
	disposeUiPartStage(staged.stageDir);
});

test('staging refuses reuse; dispose refuses non-stage and symlinked dirs', () => {
	const staged = stageUiPartBundle(transportFixture(), { stageDir: stageOf() });
	expect(() => stageUiPartBundle(transportFixture(), { stageDir: stageOf() })).toThrow(
		/already exists/
	);
	mkdirSync(join(home, 'keep-dir'));
	writeFileSync(join(home, 'keep-dir', 'f.txt'), 'keep');
	expect(() => disposeUiPartStage(join(home, 'keep-dir'))).toThrow();
	symlinkSync(join(home, 'keep-dir'), join(home, 'harness-ui-part-transport-link'));
	expect(() => disposeUiPartStage(join(home, 'harness-ui-part-transport-link'))).toThrow();
	expect(readFileSync(join(home, 'keep-dir', 'f.txt'), 'utf8')).toBe('keep');
	disposeUiPartStage(staged.stageDir);
	expect(existsSync(staged.stageDir)).toBe(false);
});

test('every transport attempt gets its own remote stage directory without deleting prior folders', () => {
	const first = stageUiPartBundle(transportFixture());
	const second = stageUiPartBundle(transportFixture());
	try {
		const mkdir1 = first.plan.steps.find((s) => s.id === 'mkdir-remote')!.argv.at(-1)!;
		const mkdir2 = second.plan.steps.find((s) => s.id === 'mkdir-remote')!.argv.at(-1)!;
		expect(mkdir1).not.toBe(mkdir2);
		expect(mkdir1).not.toMatch(/\brm\b/);
		expect(mkdir2).not.toMatch(/\brm\b/);
		expect(first.manifest.runId).toBe(second.manifest.runId);
	} finally {
		disposeUiPartStage(first.stageDir);
		disposeUiPartStage(second.stageDir);
	}
});
