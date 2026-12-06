import { readdirSync, readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import { checkParts, checkSteps, planCheck } from '../scripts/run-checks';

const workflow = readFileSync('.github/workflows/harness-verify.yml', 'utf8');
/** The text of one job: from its key to the next job, or to the end of the file. */
function job(name: string): string {
	const start = workflow.indexOf(`\n  ${name}:\n`);
	const next = workflow.slice(start + 1).search(/\n {2}[\w-]+:\n/);
	return start < 0 ? '' : workflow.slice(start, next < 0 ? undefined : start + 1 + next);
}
const check = job('check-part');
const focused = job('focused');
const gate = job('check');
const verify = job('verify');
const xcode = '/Applications/Xcode_27.2.app/Contents/Developer';
/** Where a line of the verify job stands, to compare the order of its steps. */
const at = (text: string): number => verify.indexOf(text);

test('the full check stays on Linux with its display and dependency setup', () => {
	expect(check).toContain(
		'name: Full check part (${{ matrix.part }})\n    runs-on: ubuntu-latest\n    timeout-minutes: 60\n'
	);
	const checkout = check.slice(check.indexOf('actions/checkout@'), check.indexOf('- name:'));
	expect(checkout).toContain('ref: ${{ env.COMMIT }}');
	expect(checkout, 'ownership review commits must be available to the full check').toContain(
		'fetch-depth: 0'
	);
	expect(checkout).toContain('persist-credentials: false');
	expect(check).toContain('@playwright/test/cli.js install --with-deps chromium');
	expect(check).toContain('sudo apt-get install --yes git-lfs xauth libgtk-3-0t64 ffmpeg');
	const archiveRead = "git fetch --no-tags origin '+refs/harness/source/*:refs/harness/source/*'";
	expect(check, 'squash landing must retain immutable source review commits').toContain(
		archiveRead
	);
	const run = 'run: xvfb-run -a bun run check --part "${{ matrix.part }}"\n';
	expect(check.indexOf(archiveRead)).toBeLessThan(check.indexOf(run));
	expect(check).toContain(run);
	expect(check).not.toMatch(/macos|xcode|DEVELOPER_DIR/i);
});

test('CI runs every part, and one Full check job fails unless all of them pass', () => {
	const matrix = check.match(/\n {8}part: \[([^\]]+)\]\n/)?.[1].split(', ');
	expect(matrix, 'a part missing from the matrix would never run').toEqual(
		Object.keys(checkParts ?? {})
	);
	expect(check).toContain('fail-fast: false\n');
	expect(check).toContain("github.event_name == 'workflow_dispatch' && inputs.release");
	expect(focused).toContain("github.event_name != 'workflow_dispatch' || !inputs.release");
	expect(focused).toContain('bun run check --commit "$COMMIT" --ci-base "$BASE" --json');
	expect(focused).toContain('name: shared-check-result');
	expect(gate).toContain('name: Full check\n');
	expect(gate).toContain('needs: check-part\n');
	// A failed or timed out part must reach the gate. A run replaced by its twin must not turn it red.
	expect(gate, 'a cancelled run must not report a failed full check').toContain(
		"if: ${{ !cancelled() && github.event_name == 'workflow_dispatch' && inputs.release }}\n"
	);
	expect(gate).toContain("run: test '${{ needs.check-part.result }}' = success");
});

test('the parts together keep every step of the full check, in order', () => {
	const parts = Object.values(checkParts);
	expect(new Set(parts.flatMap((part) => part.steps))).toEqual(new Set(checkSteps));
	for (const { steps } of parts) {
		const positions = steps.map((step) => checkSteps.indexOf(step));
		expect(positions).toEqual([...positions].sort((left, right) => left - right));
		expect(steps, 'every part starts clean and needs its own kernel').toContain('build:kernel');
	}
	// Only the builds a later step reads may run twice. Each shard of test:e2e is its own slice.
	for (const step of checkSteps.filter((name) => !['build:kernel', 'build'].includes(name))) {
		const owners = parts.filter((part) => part.steps.includes(step));
		if (step !== 'test:e2e') expect(owners, step).toHaveLength(1);
		else
			expect(owners.map((part) => part.vitestShard)).toEqual(
				owners.map((_, index) => `${index + 1}/${owners.length}`)
			);
	}
	for (const name of ['test:package', 'check:desktop', 'check:game'])
		expect(parts.find((part) => part.steps.includes(name))?.steps).toContain('build');
});

test('a selected part runs its own steps and an unknown part runs nothing', () => {
	const whole = planCheck(['--extra']);
	expect(whole.steps).toEqual(checkSteps);
	expect(whole.command('test:e2e')).toEqual(['run', 'test:e2e']);
	expect(whole.command('check:game')).toEqual(['run', 'check:game', '--extra']);
	expect(whole.command('units:check')).toEqual(['src/cli/index.ts', 'units', 'check']);
	const shard = planCheck(['--part', 'e2e-2']);
	expect(shard.steps).toEqual(checkParts['e2e-2'].steps);
	expect(shard.command('test:e2e')).toEqual(['run', 'test:e2e', '--shard=2/2']);
	expect(shard.command('build:kernel')).toEqual(['run', 'build:kernel']);
	for (const args of [['--part'], ['--part', 'nope'], ['--part', 'toString']])
		expect(() => planCheck(args)).toThrow('Unknown check part');
});

test('the exact commit is verified on Apple silicon macOS, where native evidence exists', () => {
	expect(verify).toContain('name: Verify the exact commit\n');
	expect(verify).toMatch(/\n {4}runs-on: xcode-27\n/);
	expect(verify).toContain('test "$(uname -m)" = arm64');
	expect(verify).not.toMatch(/ubuntu|xvfb|apt-get|--with-deps/);
	expect(verify).toMatch(/\n {4}timeout-minutes: 180\n/);
});

test('one Xcode is pinned, selected for every tool that asks, and logged before anything runs', () => {
	const iosApp = 'packages/desktop/ios/App';
	const project = readFileSync(`${iosApp}/App.xcodeproj/project.pbxproj`, 'utf8');
	const capacitor = readFileSync(`${iosApp}/CapApp-SPM/Package.swift`, 'utf8');
	const minimumTargets = [...project.matchAll(/IPHONEOS_DEPLOYMENT_TARGET = ([\d.]+);/g)].map(
		([, version]) => version
	);
	expect
		.soft(minimumTargets, 'Minimum iOS version for the project and app target')
		.toEqual(['15.0', '15.0', '15.0', '15.0']);
	expect.soft(capacitor).toContain('platforms: [.iOS(.v15)]');
	expect(verify).toContain(`\n    env:\n      DEVELOPER_DIR: ${xcode}\n`);
	expect([...verify.matchAll(/Xcode_[\d.]+\.app/g)].map((found) => found[0])).toEqual([
		'Xcode_27.2.app'
	]);
	const selection = [
		'test -d "$DEVELOPER_DIR"',
		'sudo xcode-select --switch "$DEVELOPER_DIR"',
		'test "$(xcode-select -p)" = "$DEVELOPER_DIR"',
		'echo "DEVELOPER_DIR=$DEVELOPER_DIR"',
		'xcodebuild -version | grep -Fx "Xcode 27.2"',
		'xcodebuild -showsdks',
		'xcrun --sdk iphonesimulator --show-sdk-version'
	];
	for (const line of selection) expect(verify).toContain(`\n          ${line}\n`);
	expect(selection.map(at)).toEqual([...selection.map(at)].sort((left, right) => left - right));
	expect(at(selection[0])).toBeLessThan(at('bun install --frozen-lockfile'));
	expect(at(selection[0])).toBeLessThan(at('verify run --commit'));
	expect(workflow).not.toMatch(/^\s+(HOME|CODEX_HOME):/m);
});

test('the macOS job keeps every obligation of the verification', () => {
	const checkout = verify.slice(at('actions/checkout@'), at('- name:'));
	expect(checkout).toMatch(/actions\/checkout@[0-9a-f]{40} /);
	expect(checkout).toContain('ref: ${{ env.COMMIT }}');
	expect(checkout).toContain('fetch-depth: 0');
	expect(checkout).toContain('persist-credentials: false');
	for (const kept of [
		'run: npm install --global bun@1.2.18',
		'run: rustup show',
		'run: bun install --frozen-lockfile',
		'run: node node_modules/@playwright/test/cli.js install chromium',
		'run: bun run dev -- verify run --commit "$COMMIT"',
		'name: harness-record',
		'path: .cache/harness/verifications/${{ env.COMMIT }}',
		'if-no-files-found: error',
		"if: steps.verify.outcome != 'success'"
	]) {
		expect(verify).toContain(`${kept}\n`);
	}
	expect(verify).toMatch(/brew install [^\n]*git-lfs[^\n]* ffmpeg\n/);
	expect(verify).toContain('git lfs install --local\n');
	expect(verify).toMatch(/id: verify\n {8}continue-on-error: true\n/);
	expect(verify.trimEnd().endsWith('run: exit 1')).toBe(true);
	const releaseBuild = at('name: Build and verify the unsigned iOS Release app');
	expect(releaseBuild).toBeGreaterThan(at('bun install --frozen-lockfile'));
	expect(releaseBuild).toBeLessThan(at('verify run --commit'));
	for (const required of [
		'bun run cap:sync',
		"-configuration Release -destination 'generic/platform=iOS'",
		'CODE_SIGNING_ALLOWED=NO',
		'xcrun --sdk iphoneos --show-sdk-version',
		'Print :MinimumOSVersion',
		'Print :DTSDKName'
	]) {
		expect(verify.slice(releaseBuild, at('verify run --commit'))).toContain(required);
	}
});

test('existing evidence is read with a credential that is removed before the code runs', () => {
	const set = at('git config --local http.https://github.com/.extraheader "$header"');
	const read = at('bun run dev -- history fetch origin');
	const unset = at('git config --local --unset-all http.https://github.com/.extraheader');
	expect(set).toBeGreaterThan(0);
	expect([set, read, unset]).toEqual([set, read, unset].sort((left, right) => left - right));
	expect(unset).toBeLessThan(at('verify run --commit'));
	expect(workflow).not.toMatch(/echo[^\n]*(\$header|GH_TOKEN|AUTHORIZATION)|set -x|printenv/);
	expect(workflow.match(/GH_TOKEN/g)).toHaveLength(2);
});

test('focused checks share the existing read-only verification workflow', () => {
	expect(readdirSync('.github/workflows').sort()).toEqual([
		'harness-evidence.yml',
		'harness-verify.yml'
	]);
	expect(workflow.match(/continue-on-error/g)).toHaveLength(1);
	expect(workflow).not.toMatch(/\|\| true|environment:|deploy|secrets\.|SKIP|allow[-_]failure/i);
	expect(workflow).not.toMatch(/budget (establish|approve)|HARNESS_PROFILE_LABEL/);
	expect(workflow).toMatch(/^permissions:\n {2}contents: read\n/m);
	expect(workflow.match(/^ {2}[\w-]+:\n {4}name:/gm)).toHaveLength(4);
});
