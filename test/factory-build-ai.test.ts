import { afterEach, expect, it } from 'vitest';
import {
	buildFactoryTaskPrompt,
	judgeAiStepReplay,
	judgeFactoryStep,
	mockStepCode
} from '../src/commands/development-tooling/factory-command/factoryBuildRunner';
import type { FactoryPlannedPart } from '../src/commands/development-tooling/factory-command/factoryPlan.types';
import { factoryRepos } from './support/factories/factoryDesignRepo';
import { approvedPlanRepo, readDoorLockPlan } from './support/factories/factoryBuildRepo';

const repos = factoryRepos();
afterEach(() => repos.cleanup());
const decidePart = async (prefix: string) =>
	readDoorLockPlan(await approvedPlanRepo(repos.make(prefix))).parts.find(
		(candidate) => candidate.stepId === 'decide-unlock'
	)!;
/** An AI part whose ai-replay rows name no tools, like DesignFactory's draw-factory. */
const toolless = (part: FactoryPlannedPart): FactoryPlannedPart => ({
	...part,
	judgeRows: part.judgeRows.map((row) => ({ ...row, expectedTools: [] }))
});
const outputs = (part: FactoryPlannedPart) =>
	`{ ${part.contract.outputs.map((f) => `${JSON.stringify(f)}: 'x'`).join(', ')} }`;

it('judges AI parts with a scripted fake model: wrong tool fails, wording never compared', async () => {
	const decide = await decidePart('factory-build-ai-');
	const code = mockStepCode(decide);
	for (const wording of ['Sure, unlocking now!', 'Completely different phrasing.']) {
		const judged = await judgeFactoryStep(decide, code, { wording });
		expect(judged.verdicts.map((v) => [v.lane, v.passed])).toEqual([
			['ai-replay', true],
			['ai-replay', true],
			['ai-replay', true]
		]);
	}
	const wrongTool = await judgeFactoryStep(
		decide,
		code.replaceAll('"verify-pin"', '"check-schedule"')
	);
	expect(wrongTool.verdicts[0].passed).toBe(false);
	expect(wrongTool.verdicts[0].reason).toContain('verify-pin');
	const row = decide.judgeRows[0];
	const transcript = {
		scenario: 'success' as const,
		toolInputs: { 'read-sensor': {} },
		output: {}
	};
	expect(judgeAiStepReplay(row, { ...transcript, toolsCalled: ['read-sensor'] }).passed).toBe(
		false
	);
});

it('gives a tool-less AI part the shared model call and refuses code that skips it', async () => {
	const part = toolless(await decidePart('factory-build-ai-shared-'));
	const prompt = buildFactoryTaskPrompt(part);
	expect(prompt).toContain('deps.model');
	expect(prompt).toContain('structuredDesignCall');
	expect(prompt).not.toContain('with no imports');
	const right = await judgeFactoryStep(part, mockStepCode(part));
	expect(right.verdicts.every((v) => v.passed)).toBe(true);
	const fn = `export async function executeDecideUnlock(input: Record<string, unknown>)`;
	const skips = await judgeFactoryStep(part, `${fn} { return ${outputs(part)}; }\n`);
	expect(skips.verdicts[0]).toMatchObject({ passed: false });
	expect(skips.verdicts[0].reason).toContain('deps.model');
	const raw = [
		`${fn} {`,
		'\tconst key = process.env.ANTHROPIC_API_KEY;',
		"\tawait fetch('https://api.anthropic.com/v1/messages', { headers: { 'x-api-key': String(key) } });",
		`\treturn ${outputs(part)};`,
		'}',
		''
	].join('\n');
	const direct = await judgeFactoryStep(part, raw);
	expect(direct.verdicts.every((v) => !v.passed && v.reason.includes('direct-provider-call'))).toBe(
		true
	);
});

it('runs every row of a mixed AI part with the shared model call, plain rows included', async () => {
	const part = toolless(await decidePart('factory-build-ai-mixed-'));
	const mixed: FactoryPlannedPart = {
		...part,
		judgeRows: [
			...part.judgeRows,
			{
				id: 'decide-unlock:call',
				lane: 'call',
				description: 'Returns the contract outputs for valid inputs.',
				scenario: 'success',
				checkMode: 'contract'
			},
			{
				id: 'decide-unlock:missing-input',
				lane: 'failure',
				description: 'Refuses a request with no inputs.',
				scenario: 'failure',
				checkMode: 'contract',
				inputs: []
			}
		]
	};
	const judged = await judgeFactoryStep(mixed, mockStepCode(mixed));
	expect(judged.verdicts.map((v) => [v.rowId, v.passed, v.reason])).toContainEqual([
		'decide-unlock:call',
		true,
		expect.any(String)
	]);
	expect(judged.verdicts.at(-1)).toMatchObject({
		rowId: 'decide-unlock:missing-input',
		passed: true
	});
});
