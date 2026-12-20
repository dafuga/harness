import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { withTempDir } from './support/temporary';
import { expect, test } from 'vitest';

const verify = readFileSync('.github/workflows/harness-verify.yml', 'utf8');
const publish = readFileSync('.github/workflows/harness-evidence.yml', 'utf8');
const uses = (text: string) => [...text.matchAll(/uses:\s*(\S+)/g)].map((match) => match[1]);

test('every external action is pinned to a full commit hash', () => {
	const all = [...uses(verify), ...uses(publish)];
	expect(all.length).toBeGreaterThan(1);
	for (const action of all) expect(action).toMatch(/^[\w.-]+\/[\w./-]+@[0-9a-f]{40}$/);
	const caches = [...verify.matchAll(/uses: actions\/cache\/restore@/g)];
	expect(caches).toHaveLength(6);
	expect(verify.match(/uses: actions\/cache\/save@/g)).toHaveLength(6);
	expect(
		verify.match(
			/!cancelled\(\) && steps\.cache-(bun|rust|playwright)\.outputs\.cache-hit != 'true'/g
		)
	).toHaveLength(6);
	expect(verify.match(/~\/\.rustup/g)).toHaveLength(4);
	expect(verify).toContain('~/Library/Caches/ms-playwright');
	expect(verify).toContain("HARNESS_DEBT_RATCHET_BASE: ${{ github.event.before || '' }}");
});

test('code under test runs without write credentials', () => {
	expect(verify).toMatch(/^permissions:\n {2}contents: read\n/m);
	expect(verify).not.toMatch(/contents: write|pull_request_target|secrets\./);
	expect(verify).toContain('persist-credentials: false');
	expect(verify).toMatch(/push:\n\s+branches: \[main\]/);
	expect(verify).toContain('pull_request:');
	expect(verify).toContain('bun run check');
	expect(verify).toMatch(/verify run --commit/);
	expect(verify).toMatch(/npm install --global bun@\d+\.\d+\.\d+/);
	expect(verify).toContain('rustup show');
	expect(
		verify.match(/RUSTUP_TOOLCHAIN=\$\(rustup show active-toolchain/g),
		'Both CI jobs pin child-process Rust outside the repository'
	).toHaveLength(2);
});

test('publication is a separate trusted workflow that never runs the tested code', () => {
	expect(publish).toMatch(/workflow_run:\n\s+workflows: \[Harness verify\]/);
	expect(publish).not.toMatch(/pull_request|verify run|bun run check|bun run build|bun test/);
	expect(publish).toMatch(/permissions:\n {2}contents: read\n/);
	expect(publish).toMatch(/\n {4}permissions:\n {6}actions: read\n {6}contents: write\n/);
	expect(publish).toContain('ref: ${{ github.event.repository.default_branch }}');
	expect(publish).toContain(
		'github.event.workflow_run.head_repository.full_name == github.repository'
	);
	expect(publish).toMatch(/history attach --commit .+ --record/);
	expect(publish).toContain('history sync origin');
});

test('no workflow establishes, approves or relaxes a budget', () => {
	for (const text of [verify, publish]) {
		expect(text).not.toMatch(
			/budget (establish|approve)|HARNESS_PROFILE_LABEL|--force|force-with-lease/
		);
	}
});

function selectScope(cwd: string, event: string, { base = '', commit = '', release = false } = {}) {
	const script = verify.split('      - id: scope')[1].split('        run: |\n')[1].split('\n\n')[0];
	const output = join(cwd, 'result');
	writeFileSync(output, '');
	execFileSync('bash', ['-c', script], {
		cwd,
		env: {
			...process.env,
			GITHUB_EVENT_NAME: event,
			BASE: base,
			COMMIT: commit,
			RELEASE: String(release),
			RUNNER_TEMP: cwd,
			GITHUB_OUTPUT: output
		}
	});
	return readFileSync(output, 'utf8').trim();
}

test('PR coverage uses the merge base and catches deleted infrastructure across renames', async () => {
	await withTempDir('check-routing-', (cwd) => {
		const git = (...args: string[]) =>
			execFileSync(
				'git',
				['-C', cwd, '-c', 'user.name=Test', '-c', 'user.email=test@example.invalid', ...args],
				{ encoding: 'utf8' }
			).trim();
		const add = (path: string) => {
			mkdirSync(dirname(join(cwd, path)), { recursive: true });
			writeFileSync(join(cwd, path), path);
			git('add', '--', path);
			git('commit', '-qm', 'fixture');
			return git('rev-parse', 'HEAD');
		};
		git('init', '-q');
		const root = add('bun.lock');
		const main = add('package.json');
		git('checkout', '-q', '--detach', root);
		const feature = add('packages/hub/src/My component\nname.svelte');
		expect(selectScope(cwd, 'pull_request', { base: main, commit: feature })).toBe(
			'base=' + root + '\nfull=false'
		);
		renameSync(join(cwd, 'bun.lock'), join(cwd, 'moved'));
		git('add', '-A');
		git('commit', '-qm', 'rename');
		expect(selectScope(cwd, 'pull_request', { base: main, commit: 'HEAD' })).toContain('full=true');
	});
});

test('only shared infrastructure widens a PR, while main and nightly run the complete matrix', async () => {
	await withTempDir('check-events-', (cwd) => {
		const git = (...args: string[]) =>
			execFileSync('git', [
				'-C',
				cwd,
				'-c',
				'user.name=Test',
				'-c',
				'user.email=test@example.invalid',
				...args
			]);
		git('init', '-q');
		git('commit', '--allow-empty', '-qm', 'base');
		for (const path of [
			'scripts/shared-checks/checkWorker.ts',
			'packages/hub/package.json',
			'packages/hub/vite.config.ts',
			'scripts/run-checks.ts',
			'output/built-factories/X/steps/y/y.ts',
			'src/Page.svelte',
			'test/contract.test.ts'
		]) {
			mkdirSync(dirname(join(cwd, path)), { recursive: true });
			writeFileSync(join(cwd, path), 'fixture');
			git('add', '--', path);
			git('commit', '-qm', 'change');
			const full =
				!path.startsWith('src/') && !path.startsWith('output/') && !path.startsWith('test/');
			expect(selectScope(cwd, 'pull_request', { base: 'HEAD^', commit: 'HEAD' }), path).toContain(
				'full=' + String(full)
			);
		}
		for (const event of ['push', 'schedule']) expect(selectScope(cwd, event)).toBe('full=true');
		for (const release of [false, true])
			expect(selectScope(cwd, 'workflow_dispatch', { release })).toBe('full=' + String(release));
	});
	expect(verify).toContain('schedule:\n    - cron:');
	expect(verify).toContain(
		"name: Verify the exact commit\n    needs: coverage\n    if: needs.coverage.outputs.full == 'true'"
	);
	expect(publish).toContain(
		'contains(fromJSON(\'["push","schedule","workflow_dispatch"]\'), github.event.workflow_run.event)'
	);
});

test('PR summaries distinguish executed checks from reused evidence and convert milliseconds to minutes', async () => {
	await withTempDir('pr-receipt-', (cwd) => {
		const script = verify
			.split('      - name: Summarize the focused receipt')[1]
			.split('        run: |\n')[1]
			.split('      - name:')[0];
		const summary = join(cwd, 'summary');
		writeFileSync(
			join(cwd, 'shared-check-result.json'),
			JSON.stringify({
				checks: [{ source: 'executed' }, { source: 'shared-cache' }],
				elapsedMs: 91500
			})
		);
		execFileSync('bash', ['-ec', script], {
			cwd,
			env: { ...process.env, GITHUB_STEP_SUMMARY: summary }
		});
		expect(readFileSync(summary, 'utf8').trim()).toBe(
			'Recorded checks 2 • executed 1 • check minutes 1.53'
		);
	});
});
