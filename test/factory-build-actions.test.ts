import { afterEach, expect, it } from 'vitest';
import {
	buildFactoryTaskPrompt,
	judgeFactoryStep
} from '../src/commands/development-tooling/factory-command/factoryBuildRunner';
import type { FactoryPlannedPart } from '../src/commands/development-tooling/factory-command/factoryPlan.types';
import { factoryRepos } from './support/factories/factoryDesignRepo';
import {
	approvedPlanRepo,
	gitCommitPart,
	readDoorLockPlan
} from './support/factories/factoryBuildRepo';

const repos = factoryRepos();
afterEach(() => repos.cleanup());
const COMMIT_REPLY = { 'git:commit': { reply: { commit: '3f2a9c1e7b' } } };
const UNSCRIPTED_GIT =
	'Called git:commit with no scripted $actions reply in the row sample; script a realistic one.';
/** Rows the judge expects to finish: not failure-lane and not a declared stop. */
const successRows = (part: FactoryPlannedPart) =>
	part.judgeRows
		.filter((row) => row.lane !== 'failure' && row.scenario !== 'failure')
		.filter((row) => row.scenario !== 'refused-action' && row.scenario !== 'transition')
		.map((row) => row.id);
const expectOutsidePrompt = (prompt: string) => {
	expect(prompt).toContain("deps.git('commit'");
	expect(prompt).toContain('node:child_process');
	expect(prompt).toContain('$actions');
	expect(prompt).toContain('Every success row whose code calls an outside action');
};
const outputs = (part: FactoryPlannedPart) =>
	`{ ${part.contract.outputs.map((f) => `${JSON.stringify(f)}: 'x'`).join(', ')} }`;

it('gives parts with outside actions recording deps and refuses code that reaches the host', async () => {
	const pin = readDoorLockPlan(
		await approvedPlanRepo(repos.make('factory-build-outside-'))
	).parts.find((candidate) => candidate.stepId === 'verify-pin')!;
	const gitPart = gitCommitPart(pin);
	const body = `\tconst done = await deps.git('commit', { paths: ['factory.json'] });\n\treturn ${outputs(pin)};`;
	const host = [
		`const cp = process.getBuiltinModule('node:child_process');`,
		`import { execFileSync } from 'node:child_process';`,
		`const fs = require('fs');`
	];
	for (const line of host) {
		const judged = await judgeFactoryStep(
			gitPart,
			`${line}\nexport async function executeVerifyPin(input, deps) {\n${body}\n}`
		);
		expect(judged.verdicts.every((v) => !v.passed && v.reason.startsWith('host-access'))).toBe(
			true
		);
	}
	const code = `export async function executeVerifyPin(input, deps) {
	for (const name of ${JSON.stringify(pin.contract.inputs)}) if (input[name] === undefined) throw Object.assign(new Error('missing'), { code: 'E_COMMIT_FAILED' });
	try { await deps.git('commit', { paths: ['factory.json'] }); }
	catch (error) { throw Object.assign(new Error('commit failed'), { code: error.code }); }
	return ${outputs(pin)};
}`;
	const base = Object.fromEntries(pin.contract.inputs.map((name) => [name, `${name}-v`]));
	const commitFails = { ...base, $actions: { 'git:commit': { error: 'E_COMMIT_FAILED' } } };
	const unscripted = await judgeFactoryStep(gitPart, code, {
		samples: { 'verify-pin:commit-fails': commitFails }
	});
	const succeeding = successRows(gitPart);
	expect(succeeding.length).toBeGreaterThan(0);
	for (const v of unscripted.verdicts.filter((v) => succeeding.includes(v.rowId))) {
		expect([v.passed, v.reason]).toEqual([false, UNSCRIPTED_GIT]);
	}
	const judged = await judgeFactoryStep(gitPart, code, {
		samples: {
			...Object.fromEntries(succeeding.map((id) => [id, { ...base, $actions: COMMIT_REPLY }])),
			'verify-pin:commit-fails': commitFails
		}
	});
	expect(judged.verdicts.map((v) => [v.rowId, v.passed, v.reason])).toContainEqual([
		'verify-pin:commit-fails',
		true,
		'Refused the row inputs with E_COMMIT_FAILED.'
	]);
	expect(judged.verdicts.every((v) => v.passed)).toBe(true);
	const kept = judged.verdicts.find((v) => v.rowId === succeeding[0])?.sample;
	expect(kept).toMatchObject({ $actions: COMMIT_REPLY });
	expectOutsidePrompt(buildFactoryTaskPrompt(gitPart));
});

it('refuses an AI success row whose outside action has no scripted $actions reply', async () => {
	const decide = readDoorLockPlan(
		await approvedPlanRepo(repos.make('factory-build-ai-actions-'))
	).parts.find((candidate) => candidate.stepId === 'decide-unlock')!;
	const part = gitCommitPart({
		...decide,
		judgeRows: decide.judgeRows
			.filter((row) => row.lane === 'ai-replay')
			.map((row) => ({ ...row, expectedTools: [] }))
	});
	const code = `export async function executeDecideUnlock(input, deps) {
	const reply = await deps.model({ prompt: 'p', facts: input });
	const done = await deps.git('commit', { paths: ['factory.json'] });
	if (typeof done.commit !== 'string') throw Object.assign(new Error('no commit'), { code: 'E_COMMIT_FAILED' });
	return reply;
}`;
	const base = Object.fromEntries(part.contract.inputs.map((name) => [name, `${name}-v`]));
	const reply = Object.fromEntries(part.contract.outputs.map((field) => [field, { ok: true }]));
	const rows = part.judgeRows.filter(
		(row) => row.lane === 'ai-replay' && row.scenario === 'success'
	);
	expect(rows.length).toBeGreaterThan(0);
	const sample = (actions?: object) =>
		Object.fromEntries(
			rows.map((row) => [
				row.id,
				{ ...base, $model: { reply }, ...(actions ? { $actions: actions } : {}) }
			])
		);
	const unscripted = await judgeFactoryStep(part, code, { samples: sample() });
	const byId = (j: typeof unscripted, id: string) => j.verdicts.find((v) => v.rowId === id)!;
	expect([byId(unscripted, rows[0].id).passed, byId(unscripted, rows[0].id).reason]).toEqual([
		false,
		UNSCRIPTED_GIT
	]);
	const judged = await judgeFactoryStep(part, code, { samples: sample(COMMIT_REPLY) });
	expect(rows.map((row) => byId(judged, row.id).passed)).toEqual(rows.map(() => true));
});
