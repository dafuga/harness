import { expect, it } from 'vitest';
import { renderFactoryDiagram, validateFactorySpec } from '../packages/factory-runtime/src';
import {
	checkFactoryDesign,
	renderFactoryDesignDiagrams
} from '../src/commands/planning-collaboration/design-command/factoryDesignRunner';
import { loadDoorLockFixture } from './support/factories/doorLockFixture';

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
