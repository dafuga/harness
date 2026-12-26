import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, expect, it, vi } from 'vitest';
import { renderFactoryDiagram, validateFactorySpec } from '../packages/factory-runtime/src';
import { structuredDesignCall } from '../src/adapters/agents-providers/module-task-runner-adapter/structuredDesignCall';
import {
	FACTORY_DESIGN_EFFORT,
	FACTORY_DESIGN_MODEL,
	checkFactoryDesign,
	readFactoryBrief,
	renderFactoryDesignDiagrams,
	runFactoryDesign
} from '../src/commands/planning-collaboration/design-command/factoryDesignRunner';
import { factoryAiModelConfig } from '../src/configs/agents-providers/factoryAiModelConfig';
import { buildFactoryReviewSheetHtml } from '../src/commands/planning-collaboration/design-command/factoryDesignSheet';
import { designCanvasGuide } from '../src/guides/development-tooling/designCanvas';
import { loadDoorLockFixture } from './support/factories/doorLockFixture';
import {
	DOOR_LOCK_BRIEF,
	brokenDraft,
	factoryRepos,
	runScripted,
	type Reply
} from './support/factories/factoryDesignRepo';

vi.mock('../src/adapters/agents-providers/module-task-runner-adapter/structuredDesignCall', () => ({
	structuredDesignCall: vi.fn(async () => ({ model: 'paid', costUsd: 1, data: {} }))
}));

const repos = factoryRepos();
afterEach(() => {
	repos.cleanup();
	vi.mocked(structuredDesignCall).mockClear();
});

const runLive = (replies: Reply[], budgetUsd = 1) => runScripted(replies, budgetUsd);

it('accepts the DoorLock fixture and covers every round 1 Q4 and round 2 v1 field', () => {
	const spec = loadDoorLockFixture();
	expect(validateFactorySpec(spec).valid).toBe(true);
	const check = checkFactoryDesign(spec, {
		examples: [
			{
				inputs: { doorId: 'front', pinCode: '1234', requestedState: 'unlocked' },
				outputs: { locked: false, reason: 'valid pin', auditId: 'aud-1' }
			},
			{
				inputs: { doorId: 'front', pinCode: '0000', requestedState: 'unlocked' },
				error: 'INVALID_PIN'
			}
		]
	});
	expect(check.valid).toBe(true);
	expect(check.issues).toEqual([]);
	const aiStep = spec.steps.find((step) => step.kind === 'ai');
	expect(aiStep?.kind).toBe('ai');
	expect(aiStep?.ai).toMatchObject({
		model: 'claude-haiku-5-5',
		effort: 'max',
		promptFile: 'prompts/decide-unlock.md'
	});
	expect(aiStep?.ai.fallbackOrder.length).toBeGreaterThan(0);
	expect(aiStep?.ai.tools.length).toBeGreaterThan(0);
	expect(aiStep?.ai.spendCap.perRunUsd).toBeGreaterThan(0);
	expect(aiStep?.ai.spendCap.perMinuteUsd).toBeGreaterThan(0);
	expect(spec.parallelGroups?.length).toBeGreaterThan(0);
	expect(spec.budget.reserveBeforeCallUsd).toBeGreaterThan(0);
});

it('delegates schema and semantic checks to #1252 validateFactorySpec', () => {
	const spec = loadDoorLockFixture();
	spec.steps[0].placement = 'invalid-place' as unknown as (typeof spec.steps)[0]['placement'];
	const check = checkFactoryDesign(spec);
	expect(check.valid).toBe(false);
	expect(check.issues.some((issue) => issue.rule === 'invalid-placement')).toBe(true);
});

it('fails when a state is unreachable or a non-terminal state has no way out', () => {
	const unreachable = loadDoorLockFixture();
	unreachable.states.nodes.push({ id: 'orphan', description: 'Never entered.' });
	expect(checkFactoryDesign(unreachable).issues.some((i) => i.rule === 'unreachable-state')).toBe(
		true
	);

	const deadEnd = loadDoorLockFixture();
	deadEnd.states.nodes.push({ id: 'trapped', description: 'Entered but never exited.' });
	deadEnd.states.transitions.push({ from: 'verifying', to: 'trapped', on: 'stuck' });
	expect(checkFactoryDesign(deadEnd).issues.some((i) => i.rule === 'dead-end-state')).toBe(true);
});

it('fails when an outside call lacks a failure row or permission', () => {
	const missingFailure = loadDoorLockFixture();
	missingFailure.failures = missingFailure.failures.filter(
		(row) => row.action !== 'lock-actuator.set'
	);
	expect(
		checkFactoryDesign(missingFailure).issues.some((i) => i.rule === 'outside-call-failure')
	).toBe(true);

	const missingPerm = loadDoorLockFixture();
	missingPerm.permissions = missingPerm.permissions.filter((p) => p.action !== 'lock-actuator.set');
	expect(checkFactoryDesign(missingPerm).issues.some((i) => i.rule === 'missing-permission')).toBe(
		true
	);
});

it('fails when examples do not match the declared interface', () => {
	const spec = loadDoorLockFixture();
	const check = checkFactoryDesign(spec, {
		examples: [{ inputs: { unknownField: 'x' }, outputs: { extraOutput: 1 }, error: 'UNKNOWN' }]
	});
	expect(check.valid).toBe(false);
	expect(check.issues.some((issue) => issue.rule === 'example-interface-mismatch')).toBe(true);
});

it('generates Mermaid diagrams from factory.json using #1252 renderFactoryDiagram', () => {
	const spec = loadDoorLockFixture();
	const diagrams = renderFactoryDesignDiagrams(spec);
	expect(diagrams.line).toBe(renderFactoryDiagram(spec));
	expect(diagrams.states).toContain('stateDiagram-v2');
	expect(diagrams.states).toContain('[*] --> idle');
	expect(diagrams.flows).toContain('sequenceDiagram');
	expect(diagrams.data).toContain('erDiagram');
});

it('reads a 5-15 line brief and refuses short, long and unsafe-name input', async () => {
	const root = repos.make();
	expect(readFactoryBrief(root, { goal: DOOR_LOCK_BRIEF })).toBe(DOOR_LOCK_BRIEF);
	const four = DOOR_LOCK_BRIEF.split('\n').slice(0, 4).join('\n');
	expect(() => readFactoryBrief(root, { goal: four })).toThrow(/brief-length/);
	const long = Array.from({ length: 16 }, (_, i) => `Line ${i + 1}.`).join('\n');
	expect(() => readFactoryBrief(root, { goal: long })).toThrow(/brief-length/);
	await expect(
		runFactoryDesign('../x', { root, goal: DOOR_LOCK_BRIEF, item: 'it-1', mock: true })
	).rejects.toThrow(/unsafe-name/);
});

it('draws with the configured first rung; a valid draft needs no fix call and no final reader', async () => {
	const { model, effort } = factoryAiModelConfig;
	expect([FACTORY_DESIGN_MODEL, FACTORY_DESIGN_EFFORT]).toEqual([model, effort]);
	const { run, calls } = runLive([{ data: loadDoorLockFixture() }]);
	const receipt = await run;
	expect(calls.map((c) => [c.role, c.model, c.effort])).toEqual([['draw', model, effort]]);
	expect(calls[0].prompt).toContain(DOOR_LOCK_BRIEF);
	expect(receipt.selfFixRounds).toBe(0);
	expect(validateFactorySpec(receipt.spec).valid).toBe(true);
});

it('sends an invalid draft to the fix loop with brief, draft and problems; fixed in round 1', async () => {
	const { run, calls } = runLive([{ data: brokenDraft() }, { data: loadDoorLockFixture() }]);
	const receipt = await run;
	expect(calls.map((c) => c.role)).toEqual(['draw', 'self-fix']);
	expect(calls[1].prompt).toContain(DOOR_LOCK_BRIEF);
	expect(calls[1].prompt).toContain('outside-call-failure');
	expect(calls[1].prompt).toContain('"name": "DoorLock"');
	expect(receipt.selfFixRounds).toBe(1);
});

it('stops after 2 fix rounds and lists the remaining problems', async () => {
	const { run, calls } = runLive([{ data: brokenDraft() }]);
	await expect(run).rejects.toThrow(/still-failing.*outside-call-failure/s);
	expect(calls.map((c) => c.role)).toEqual(['draw', 'self-fix', 'self-fix']);
});

it('reports model-failed and over-budget draws', async () => {
	await expect(runLive([new Error('provider down')]).run).rejects.toThrow(/model-failed/);
	const pricey = runLive([{ costUsd: 3, data: loadDoorLockFixture() }], 1);
	await expect(pricey.run).rejects.toThrow(/over-budget/);
});

it('--mock answers the draw through a fake model on the same path: 0 paid calls', async () => {
	const root = repos.make();
	const receipt = await runFactoryDesign('DoorLock', {
		root,
		goal: DOOR_LOCK_BRIEF,
		item: 'it-1',
		mock: true,
		skipPngRender: true
	});
	expect(receipt.modelCalls[0]).toMatchObject({ role: 'draw', costUsd: 0, paid: false });
	expect(
		validateFactorySpec(JSON.parse(readFileSync(join(root, receipt.factoryPath), 'utf8'))).valid
	).toBe(true);
	expect(receipt.paidCalls).toBe(0);
	expect(structuredDesignCall).not.toHaveBeenCalled();
});

it('refuses production destinations in mock mode and documents factory in harness info design', async () => {
	const root = repos.make();
	await expect(
		runFactoryDesign('DoorLock', {
			root,
			goal: DOOR_LOCK_BRIEF,
			item: 'it-1',
			mock: true,
			env: { NODE_ENV: 'production' },
			skipPngRender: true
		})
	).rejects.toThrow(/production/i);
	await expect(
		runFactoryDesign('DoorLock', {
			root,
			goal: DOOR_LOCK_BRIEF,
			item: 'it-1',
			mock: true,
			reviewUrl: 'https://hub.harness.example/api/review',
			skipPngRender: true
		})
	).rejects.toThrow(/production|destination|mock/i);

	const text = [
		designCanvasGuide.summary,
		...designCanvasGuide.steps,
		...designCanvasGuide.rules,
		...(designCanvasGuide.contains ?? []),
		...(designCanvasGuide.exampleCommands ?? [])
	].join('\n');
	expect(text).toContain('harness design factory');
	expect(text).toContain('designs/factories/<Name>/factory.json');
});

it('renders the full AI model ladder in design sheet AI boxes and wraps long ladders cleanly', () => {
	const spec = loadDoorLockFixture();
	const aiStep = spec.steps.find((s) => s.kind === 'ai')!;
	aiStep.ai.model = 'muse-ember-1.1';
	aiStep.ai.effort = 'medium';
	aiStep.ai.fallbackOrder = ['muse-ember-1.1', 'claude-haiku-5-5:max', 'claude-sonnet-5-5:medium'];
	aiStep.ai.modelLadder = [
		{ model: 'muse-ember-1.1', effort: 'medium', maxBudgetUsd: 0.05 },
		{ model: 'claude-haiku-5-5', effort: 'max', maxBudgetUsd: 0.25 },
		{ model: 'claude-sonnet-5-5', effort: 'medium', maxBudgetUsd: 0.5 }
	];
	const html = buildFactoryReviewSheetHtml(spec);
	expect(html).toContain('AI · Ember 1.1 → Haiku max → Sonnet med');

	// Verify wrapping for an extra-long ladder so box height expands and stays inside 320px width.
	aiStep.ai.modelLadder.push({ model: 'claude-opus-5-5', effort: 'high' });
	const wrapped = buildFactoryReviewSheetHtml(spec);
	expect(wrapped).toContain('→ Opus high');
	expect(wrapped).toContain('height="82"');
});
