import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, expect, it } from 'vitest';
import { renderFactoryDiagram, validateFactorySpec } from '../packages/factory-runtime/src';
import {
	FACTORY_DESIGN_EFFORT,
	FACTORY_DESIGN_MODEL,
	checkFactoryDesign,
	renderFactoryDesignDiagrams,
	runFactoryDesign
} from '../src/commands/planning-collaboration/design-command/factoryDesignRunner';
import { designCanvasGuide } from '../src/guides/development-tooling/designCanvas';
import { loadDoorLockFixture } from './support/factories/doorLockFixture';

const tempDirs: string[] = [];
function makeTempDir(prefix: string): string {
	const dir = mkdtempSync(join(tmpdir(), prefix));
	tempDirs.push(dir);
	return dir;
}
afterEach(() => {
	while (tempDirs.length > 0) rmSync(tempDirs.pop()!, { recursive: true, force: true });
});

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

it('uses claude-haiku-5-5 at max effort for drawing, self-fix rounds, and final reader', async () => {
	const root = makeTempDir('factory-design-live-');
	const calls: Array<{ role: string; model: string; effort: string }> = [];
	const broken = loadDoorLockFixture();
	broken.failures = [];
	let drawCount = 0;

	const receipt = await runFactoryDesign('DoorLock', {
		root,
		goal: 'Toy door-lock state machine',
		budgetUsd: 1,
		skipPngRender: true,
		modelCaller: async (request) => {
			calls.push({ role: request.role, model: request.model, effort: request.effort });
			if (request.role === 'draw' || request.role === 'self-fix') {
				drawCount += 1;
				return {
					model: request.model,
					costUsd: 0.02,
					data: drawCount === 1 ? broken : loadDoorLockFixture()
				};
			}
			return { model: request.model, costUsd: 0.01, data: { approved: true, notes: ['OK'] } };
		}
	});

	expect(calls.map((c) => c.role)).toEqual(['draw', 'self-fix', 'final-reader']);
	for (const call of calls) {
		expect(call.model).toBe(FACTORY_DESIGN_MODEL);
		expect(call.effort).toBe(FACTORY_DESIGN_EFFORT);
	}
	expect(receipt.selfFixRounds).toBe(1);
	expect(receipt.review.question).toMatch(/^Review the design \([a-f0-9]{12}\)\?$/);
	const saved = JSON.parse(
		readFileSync(join(root, 'designs/factories/DoorLock/factory.json'), 'utf8')
	);
	expect(saved.name).toBe('DoorLock');
});

it('refuses production destinations in mock mode and documents factory in harness info design', async () => {
	const root = makeTempDir('factory-design-mock-');
	await expect(
		runFactoryDesign('DoorLock', {
			root,
			mock: true,
			env: { NODE_ENV: 'production' },
			skipPngRender: true
		})
	).rejects.toThrow(/production/i);
	await expect(
		runFactoryDesign('DoorLock', {
			root,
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
