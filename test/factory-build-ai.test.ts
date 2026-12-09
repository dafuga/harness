import { afterEach, expect, it } from 'vitest';
import {
	buildFactoryTaskPrompt,
	judgeAiStepReplay,
	judgeFactoryStep,
	mockStepCode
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

it('lets a failure row script the model reply or error through the $model sample key', async () => {
	const part = toolless(await decidePart('factory-build-ai-model-rows-'));
	const fn = 'executeDecideUnlock';
	const failureRow = (id: string, replay = false) => ({
		id: `decide-unlock:${id}`,
		...(replay
			? { lane: 'ai-replay' as const, scenario: 'refused-action' as const }
			: { lane: 'failure' as const, scenario: 'failure' as const }),
		description: `Refuses when the model ${id}.`,
		checkMode: 'contract' as const,
		inputs: part.contract.inputs
	});
	const scripted: FactoryPlannedPart = {
		...part,
		contract: { ...part.contract, errors: ['BAD_SHAPE', 'BUDGET_CAP', 'E_PAID_CALL_IN_MOCK'] },
		judgeRows: [
			...part.judgeRows,
			...['bad-shape', 'budget-cap'].map((id) => failureRow(id)),
			failureRow('paid-refused', true)
		]
	};
	const code = `export async function ${fn}(input, deps) {
	if ('$model' in input) throw Object.assign(new Error('leaked'), { code: 'LEAKED' });
	let reply;
	try { reply = await deps.model({ prompt: 'p', facts: input }); }
	catch (error) { throw Object.assign(new Error(error.message), { code: error.code ?? error.message }); }
	if (!reply || typeof reply.${part.contract.outputs[0]} !== 'object') throw Object.assign(new Error('bad'), { code: 'BAD_SHAPE' });
	return reply;
}`;
	const base = Object.fromEntries(part.contract.inputs.map((name) => [name, `${name}-v`]));
	const good = Object.fromEntries(part.contract.outputs.map((field) => [field, { ok: true }]));
	const replays = part.judgeRows.filter((row) => row.lane === 'ai-replay');
	const judged = await judgeFactoryStep(scripted, code, {
		samples: {
			...Object.fromEntries(replays.map((row) => [row.id, { ...base, $model: { reply: good } }])),
			'decide-unlock:bad-shape': { ...base, $model: { reply: { wrong: 1 } } },
			'decide-unlock:budget-cap': { ...base, $model: { error: 'BUDGET_CAP' } },
			'decide-unlock:paid-refused': { ...base, $model: { error: 'E_PAID_CALL_IN_MOCK' } }
		}
	});
	expect(judged.verdicts.slice(-3).map((v) => [v.rowId, v.passed, v.reason])).toEqual([
		['decide-unlock:bad-shape', true, 'Refused the row inputs with BAD_SHAPE.'],
		['decide-unlock:budget-cap', true, 'Refused the row inputs with BUDGET_CAP.'],
		['decide-unlock:paid-refused', true, 'Model failure stopped the step.']
	]);
	expect(judged.verdicts.filter((v) => !v.passed && !v.rowId.includes('fail'))).toEqual([]);
	const reader = { ...scripted, contract: { ...scripted.contract, inputs: ['factory.json'] } };
	const shape = buildFactoryTaskPrompt(reader).match(/factory\.json has this shape[^:]*: (\{.*\})$/m)!;
	const copied = { ...good, [part.contract.outputs[0]]: JSON.parse(shape[1]) };
	const copy = await judgeFactoryStep(scripted, code, {
		samples: { [replays[0].id]: { ...base, $model: { reply: copied } } }
	});
	expect(copy.verdicts[0]).toMatchObject({ rowId: replays[0].id, passed: false });
	expect(copy.verdicts[0].reason).toContain('copies the factory.json shape example');
	expect(buildFactoryTaskPrompt(scripted)).toContain('$model');
	expect(buildFactoryTaskPrompt(scripted)).toContain('realistic reply with every output field');
});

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
