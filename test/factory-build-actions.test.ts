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
	const judged = await judgeFactoryStep(gitPart, code, {
		samples: {
			'verify-pin:commit-fails': {
				...base,
				$actions: { 'git:commit': { error: 'E_COMMIT_FAILED' } }
			}
		}
	});
	expect(judged.verdicts.map((v) => [v.rowId, v.passed, v.reason])).toContainEqual([
		'verify-pin:commit-fails',
		true,
		'Refused the row inputs with E_COMMIT_FAILED.'
	]);
	expect(judged.verdicts.every((v) => v.passed)).toBe(true);
	const prompt = buildFactoryTaskPrompt(gitPart);
	expect(prompt).toContain("deps.git('commit'");
	expect(prompt).toContain('node:child_process');
	expect(prompt).toContain('$actions');
});
