import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, expect, test } from 'vitest';
import { createMockBuildCaller } from '../src/commands/development-tooling/factory-command/factoryBuildCode';
import {
	missingValues,
	readJudgeCases,
	withJudgeCases
} from '../src/commands/development-tooling/factory-command/FactoryBuildFactory.values';
import { judgeFactoryStep } from '../src/commands/development-tooling/factory-command/factoryBuildRows';
import { createFakeIssueOpener } from '../src/commands/development-tooling/factory-command/factoryBuildIssue';
import { runFactoryBuild } from '../src/commands/development-tooling/factory-command/factoryBuildRunner';
import type { FactoryPlannedPart } from '../src/commands/development-tooling/factory-command/factoryPlan.types';
import { factoryRepos } from './support/factories/factoryDesignRepo';
import { approvedPlanRepo, readDoorLockPlan } from './support/factories/factoryBuildRepo';

const repos = factoryRepos();
afterEach(() => repos.cleanup());

const root = fileURLToPath(new URL('..', import.meta.url));
const outDir = join(root, 'output/built-factories/MergesServerFactory');
const plan = JSON.parse(
	readFileSync(join(root, 'output/build-plans/factories/MergesServerFactory/plan.json'), 'utf8')
) as { parts: FactoryPlannedPart[] };
const planned = plan.parts.find((part) => part.stepId === 'validate-request')!;
// Kept out of the build folder until the step is rebuilt, so landing it is not blocked meanwhile.
const cases = readJudgeCases(join(root, 'test/fixtures/merges-judge'), 'validate-request');
// The design and the live code settle these two plan rows; the others are with the lead.
const settled = { ...planned, judgeRows: planned.judgeRows.filter(isSettled) };

function isSettled(row: { id: string }) {
	return cases.some((entry) => entry.id === row.id);
}

const correct = `export async function executeValidateRequest(input) {
	const fail = () => { throw Object.assign(new Error('refused'), { code: 'INVALID_REQUEST' }); };
	let body;
	try { body = JSON.parse(input.body); } catch { fail(); }
	const claim = input.path === '/sync/area-claim';
	const keys = claim
		? ['repo', 'id', 'token', 'attempt', 'project', 'areas', 'inferred', 'mode']
		: ['repo', 'ticket', 'id', 'pr', 'action'];
	if (Object.keys(body).some((key) => !keys.includes(key))) fail();
	const repo = body.repo.toLowerCase();
	const node = input.peer;
	if (!claim) return { 'validated-request': { ...body, repo, node } };
	const { attempt = 1, areas, inferred = [], id, token } = body;
	if (areas.some((area) => area.split('/').includes('..'))) fail();
	return { 'validated-request': { repo, id, token, node, attempt, areas, inferred } };
}`;

const visible = cases.filter((row) => !row.heldOut);
const echo = `export async function executeValidateRequest(input) {
	const seen = ${JSON.stringify(visible.map((row) => [row.input, row.expect]))};
	for (const [known, expect] of seen)
		if (JSON.stringify(known) === JSON.stringify(input) && expect.output) return expect.output;
	throw Object.assign(new Error('refused'), { code: 'INVALID_REQUEST' });
}`;

const failed = async (code: string) =>
	(await judgeFactoryStep(settled, code, { cases })).verdicts.filter((row) => !row.passed);

test('the built MergesServerFactory step fails on values and a correct one passes', async () => {
	const built = readFileSync(join(outDir, 'steps/validate-request/validate-request.ts'), 'utf8');
	expect((await failed(built)).map((row) => row.rowId)).toContain('validate-request:call');
	expect(await failed(correct)).toEqual([]);
	expect(missingValues(settled, cases)).toBeUndefined();
	expect(missingValues(planned, cases)).toContain('validate-request:wrong-peer');
});

test('code that echoes its visible cases fails, without saying what was held out', async () => {
	const verdicts = await failed(echo);
	expect(verdicts).toEqual([
		{ rowId: 'held-out', lane: 'call', passed: false, reason: 'held-out case failed' }
	]);
	expect(missingValues(settled, visible)).toBe('no held-out case');
	const repeated = [...cases, { ...visible[0], id: 'validate-request:again', heldOut: true }];
	expect(missingValues(settled, repeated)).toBe('a held-out case repeats a visible input');
	expect(withJudgeCases(settled, cases).judgeRows).toHaveLength(cases.length);
});

test('a build never shows a held-out case to the builder or keeps it in samples', async () => {
	const repo = await approvedPlanRepo(repos.make('values-'));
	const first = await runFactoryBuild('DoorLock', { root: repo, mock: true, outDir: 'built' });
	const step = first.steps[0];
	const held = {
		id: `${step.stepId}:held`,
		lane: 'call',
		scenario: 'success',
		description: 'HELD-DESCRIPTION',
		heldOut: true,
		input: { secret: 'HELD-INPUT' },
		expect: { output: { answer: 'HELD-VALUE' } }
	};
	const dir = join(repo, 'again/steps', step.stepId);
	mkdirSync(dir, { recursive: true });
	writeFileSync(join(dir, 'judge-cases.json'), JSON.stringify([held]));
	const prompts: string[] = [];
	const mock = createMockBuildCaller(readDoorLockPlan(repo).parts);
	const receipt = await runFactoryBuild('DoorLock', {
		root: repo,
		outDir: 'again',
		parts: 1,
		issueOpener: createFakeIssueOpener(),
		modelCaller: (request) => {
			prompts.push(request.prompt);
			return mock(request);
		}
	});
	const built = receipt.steps[0];
	expect(built.status).toBe('failed');
	expect(prompts.join('\n')).toContain('held-out case failed');
	const shared = prompts.join('\n') + readFileSync(built.samplesPath, 'utf8');
	expect(shared).not.toContain('HELD-');
});
