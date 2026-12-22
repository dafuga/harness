import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { afterEach, expect, test } from 'vitest';
import {
	buildWaves,
	keepProblem
} from '../src/commands/development-tooling/factory-command/FactoryBuildFactory.kept';
import { stepLine } from '../src/commands/development-tooling/factory-command/FactoryBuildFactory.print';
import { createFakeIssueOpener } from '../src/commands/development-tooling/factory-command/factoryBuildIssue';
import { runFactoryBuild } from '../src/commands/development-tooling/factory-command/factoryBuildRunner';
import { factoryRepos } from './support/factories/factoryDesignRepo';
import {
	approvedPlanRepo,
	readDoorLockPlan,
	scriptedBuildCaller
} from './support/factories/factoryBuildRepo';

const repos = factoryRepos();
afterEach(() => repos.cleanup());

const list = 'scripts/shared-checks/unvaluedSteps.json';
const out = 'output/built-factories/DoorLock';
const git = (root: string, ...args: string[]) => execFileSync('git', args, { cwd: root });

function write(root: string, path: string, text: string) {
	mkdirSync(dirname(join(root, path)), { recursive: true });
	writeFileSync(join(root, path), text);
}

/** A repo whose base branch holds the built DoorLock and the list of steps without values. */
async function repoWithBase(unlisted: string[] = []) {
	const root = await approvedPlanRepo(repos.make('kept-'));
	await runFactoryBuild('DoorLock', { root, mock: true });
	const { parts } = readDoorLockPlan(root);
	const steps = parts.map((part) => part.stepId).filter((id) => !unlisted.includes(id));
	write(root, list, JSON.stringify(steps.map((id) => `DoorLock/${id}`)));
	git(root, 'add', '-A', '-f');
	git(root, 'commit', '-qm', 'base');
	git(root, 'update-ref', 'refs/remotes/origin/main', 'HEAD');
	return { root, parts, place: { root, factoryName: 'DoorLock', outDir: join(root, out) } };
}

const codeFile = (root: string, id: string) => join(root, out, 'steps', id, `${id}.ts`);

test('unchanged listed steps are kept as they are and never called passed', async () => {
	const { root, parts, place } = await repoWithBase();
	expect(() => buildWaves(parts, place, true)).not.toThrow();
	const file = codeFile(root, parts[0].stepId);
	const before = [readFileSync(file, 'utf8'), statSync(file).mtimeMs];
	const { calls, caller } = scriptedBuildCaller(root);
	const receipt = await runFactoryBuild('DoorLock', {
		root,
		parts: parts.length,
		modelCaller: caller,
		issueOpener: createFakeIssueOpener()
	});
	expect(calls).toEqual([]);
	expect([readFileSync(file, 'utf8'), statSync(file).mtimeMs]).toEqual(before);
	expect(receipt.steps.map((step) => step.status)).toEqual(parts.map(() => 'no-expected-values'));
	expect(receipt.steps.flatMap((step) => step.verdicts)).toEqual([]);
	expect(stepLine(receipt.steps[0])).toContain('not passed');
	expect(readFileSync(receipt.sheet.htmlPath, 'utf8')).toContain(`0/${parts.length} parts passed`);
	const logged = receipt.run.steps.map((step) => step.status);
	expect(logged).not.toContain('passed');
});

test('an old step whose code changed is refused, also when the change is committed', async () => {
	const { root, parts, place } = await repoWithBase();
	const { stepId } = parts[0];
	const file = codeFile(root, stepId);
	writeFileSync(file, readFileSync(file, 'utf8') + '\n// changed\n');
	const refusal = `${stepId}: no expected value for`;
	expect(() => buildWaves(parts, place, true)).toThrow(refusal);
	expect(keepProblem(place, parts[0])).toBe('its code differs from origin/main');
	git(root, 'commit', '-qam', 'change');
	expect(keepProblem(place, parts[0])).toBe('its code differs from origin/main');
});

test('an old step whose contract or test rows changed is refused', async () => {
	const { parts, place } = await repoWithBase();
	const contract = { ...parts[0].contract, responsibility: 'Something else.' };
	const changed = 'its contract differs from origin/main';
	expect(keepProblem(place, { ...parts[0], contract })).toBe(changed);
	expect(keepProblem(place, { ...parts[0], judgeRows: parts[0].judgeRows.slice(1) })).toBe(changed);
});

test('a step missing from the base list is refused, whatever the local list says', async () => {
	const probe = await repoWithBase();
	const { stepId } = probe.parts[0];
	const { root, parts, place } = await repoWithBase([stepId]);
	write(root, list, JSON.stringify(parts.map((part) => `DoorLock/${part.stepId}`)));
	git(root, 'commit', '-qam', 'grow the list');
	expect(keepProblem(place, parts[0])).toBe('it is not on the list of origin/main');
	expect(() => buildWaves(parts, place, true)).toThrow('it is not on the list of origin/main');
});

test('without a base list nothing is kept', async () => {
	const { root, parts, place } = await repoWithBase();
	git(root, 'update-ref', '-d', 'refs/remotes/origin/main');
	expect(keepProblem(place, parts[0])).toContain('no list');
	expect(() => buildWaves(parts, place, true)).toThrow('Cannot judge values');
});
