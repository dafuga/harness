import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync, statSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { withTempDir } from './support/temporary';
import { kernelPrerequisite } from '../scripts/shared-checks/checkSnapshot';
import type { CheckSnapshot, CheckAttempt } from '../scripts/shared-checks/checkExecution.types';
import { expect, test } from 'vitest';
import { planCheck } from '../scripts/run-checks';
import {
	partialRelease,
	planReleaseShards,
	releasePartNames
} from '../scripts/shared-checks/checkReleasePlan';
import type { CheckPlan } from '../scripts/shared-checks/sharedCheck.types';

const matrix = planCheck([]);
const plan: CheckPlan = {
	mode: 'release',
	checks: ['test-factory:Tasks:mock', ...matrix.steps].map((id) => ({ id, command: ['bun', id] }))
};
const names = planReleaseShards(plan.checks).map(({ name }) => name);

function reported(parts?: string[]): string[] {
	const { checks } = partialRelease(plan, { parts });
	return planReleaseShards(checks, parts).flatMap(({ name, steps }) =>
		steps.flatMap((step) => (step.reported ? [`${name} ${step.check.command.join(' ')}`] : []))
	);
}

test('two computers sharing a release together run every check, and repeat only builds', () => {
	const mine = ['static', 'unit-1', 'unit-2'];
	const theirs = names.filter((name) => !mine.includes(name));
	const both = [...reported(mine), ...reported(theirs)].map((line) => line.replace(/^\S+ /, ''));
	const whole = reported().map((line) => line.replace(/^\S+ /, ''));
	expect(new Set(both)).toEqual(new Set(whole));
	const repeated = both.filter((line, index) => both.indexOf(line) !== index);
	expect(repeated.every((line) => /^bun build(:kernel)?$/.test(line))).toBe(true);
});

test('a part runs only its own shards and is marked as partial', () => {
	const part = partialRelease(plan, { parts: ['static'] });
	expect(part.parts).toEqual(['static']);
	expect(planReleaseShards(part.checks, part.parts).map(({ name }) => name)).toEqual(['static']);
	expect(part.checks.map(({ id }) => id)).not.toContain('test:e2e');
	expect(partialRelease(plan, {})).toBe(plan);
});

test('part names are checked before a request is queued', () => {
	expect(releasePartNames(undefined)).toBeUndefined();
	expect(releasePartNames('static,package,package', true)).toEqual(['package', 'static']);
	expect(() => releasePartNames('static')).toThrow('--release');
	expect(() => releasePartNames('statc', true)).toThrow('Unknown: statc');
	expect(() => releasePartNames('', true)).toThrow('Unknown');
});

const kernel = { id: 'build:kernel', command: ['bun', 'run', 'build:kernel'] };
function fixture(root: string, name: string) {
	const directory = join(root, name);
	mkdirSync(directory);
	const git = (...args: string[]) => execFileSync('git', args, { cwd: directory });
	git('init', '-q');
	git('-c', 'user.name=test', '-c', 'user.email=a@b', 'commit', '-qm', 'test', '--allow-empty');
	return { directory, signal: new AbortController().signal } as CheckSnapshot;
}

test('one host build gives simultaneous release shards independent kernel copies', async () => {
	await withTempDir('host-kernel-', async (root) => {
		const a = fixture(root, 'a'),
			b = fixture(root, 'b'),
			c = fixture(root, 'c');
		const sibling = join(root, 'unrelated');
		writeFileSync(sibling, 'safe');
		let runs = 0;
		const invoke = kernelPrerequisite(async ({ directory }) => {
			runs++;
			const out = join(directory, 'target/kernel');
			mkdirSync(out, { recursive: true });
			for (const name of ['impact-kernel', 'impact-kernel.wasm', 'build.json'])
				writeFileSync(join(out, name), name, { mode: name === 'impact-kernel' ? 0o755 : 0o644 });
			return { status: 'passed' } as CheckAttempt;
		});
		await Promise.all([invoke(a, kernel), invoke(b, kernel)]);
		writeFileSync(join(a.directory, 'target/kernel/impact-kernel'), 'mutated');
		await invoke(c, kernel);
		expect(runs).toBe(1);
		for (const { directory } of [b, c]) {
			const out = join(directory, 'target/kernel');
			expect(statSync(join(out, 'impact-kernel')).mode & 0o100).toBeTruthy();
			for (const name of ['impact-kernel', 'impact-kernel.wasm', 'build.json'])
				expect(readFileSync(join(out, name), 'utf8')).toBe(name);
		}
		expect(readFileSync(sibling, 'utf8')).toBe('safe');
	});
});

test('a failed kernel cannot supply a successful prerequisite', async () => {
	await withTempDir('failed-kernel-', async (root) => {
		const invoke = kernelPrerequisite(async () => ({ status: 'failed' }) as CheckAttempt);
		const a = fixture(root, 'a'),
			b = fixture(root, 'b');
		expect((await invoke(a, kernel)).status).toBe('failed');
		expect((await invoke(b, kernel)).status).toBe('failed');
		expect(existsSync(join(b.directory, 'target'))).toBe(false);
	});
});
