import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import type { FactorySpec } from '../../../src/validators/factory-spec/FactorySpec.types';
import {
	FactorySpecValidator,
	validateFactorySpec
} from '../../../src/validators/factory-spec/FactorySpecValidator';
import { factorySpecSchema } from '../../../src/validators/factory-spec/factorySpecSchema';

const fixturesDir = join(import.meta.dirname, '../../../fixtures');
const validator = new FactorySpecValidator();

function loadFixture(name: string): FactorySpec {
	return JSON.parse(readFileSync(join(fixturesDir, name), 'utf8')) as FactorySpec;
}

function clone<T>(value: T): T {
	return JSON.parse(JSON.stringify(value)) as T;
}

function asMutableSpec(name: string): Record<string, unknown> {
	return clone(loadFixture(name)) as unknown as Record<string, unknown>;
}

describe('FactorySpecValidator fixtures', () => {
	it('validates the DoorLock fixture from #979', () => {
		const result = validator.validate(loadFixture('door-lock.factory.json'));
		expect(result.valid).toBe(true);
		expect(result.errors).toEqual([]);
		expect(result.spec?.name).toBe('DoorLock');
	});

	it('validates the Nudge talks to Mom fixture from #1238', () => {
		const result = validateFactorySpec(loadFixture('nudge-talks-to-mom.factory.json'));
		expect(result.valid).toBe(true);
		expect(result.errors).toEqual([]);
		expect(result.spec?.steps.every((step) => step.placement === 'server')).toBe(true);
	});
});

describe('FactorySpecValidator AI step rules', () => {
	it('rejects an unknown step kind', () => {
		const spec = asMutableSpec('door-lock.factory.json');
		(spec.steps as Array<Record<string, unknown>>)[0].kind = 'manual';
		const result = validator.validate(spec);
		expect(result.valid).toBe(false);
		expect(result.issues.some((issue) => issue.rule === 'unknown-step-kind')).toBe(true);
	});

	it('converts to the JSON schema the live draw call sends and still refuses ai on a code step', () => {
		const toLiveSchema = () =>
			JSON.stringify(z.toJSONSchema(factorySpecSchema, { io: 'input', target: 'draft-07' }));
		expect(toLiveSchema).not.toThrow();
		expect(toLiveSchema()).toContain('"steps"');
		const spec = asMutableSpec('door-lock.factory.json');
		const codeStep = (spec.steps as Array<Record<string, unknown>>).find((s) => s.kind === 'code')!;
		codeStep.ai = { model: 'claude-sonnet-5-5' };
		expect(validator.validate(spec).valid).toBe(false);
	});

	it('rejects an ai step missing model', () => {
		const spec = asMutableSpec('nudge-talks-to-mom.factory.json');
		const aiStep = (spec.steps as Array<Record<string, unknown>>).find((s) => s.kind === 'ai')!;
		delete (aiStep.ai as Record<string, unknown>).model;
		const result = validator.validate(spec);
		expect(result.valid).toBe(false);
		expect(result.issues.some((issue) => issue.rule === 'ai-step-config')).toBe(true);
	});

	it('rejects an ai step missing fallback order', () => {
		const spec = clone(loadFixture('nudge-talks-to-mom.factory.json'));
		const aiStep = spec.steps.find((s) => s.kind === 'ai');
		if (aiStep?.kind === 'ai') aiStep.ai.fallbackOrder = [];
		const result = validator.validate(spec);
		expect(result.valid).toBe(false);
		expect(result.issues.some((issue) => issue.rule === 'ai-step-config')).toBe(true);
	});

	it('rejects an ai step missing spend cap', () => {
		const spec = asMutableSpec('nudge-talks-to-mom.factory.json');
		const aiStep = (spec.steps as Array<Record<string, unknown>>).find((s) => s.kind === 'ai')!;
		delete (aiStep.ai as Record<string, unknown>).spendCap;
		const result = validator.validate(spec);
		expect(result.valid).toBe(false);
		expect(result.issues.some((issue) => issue.rule === 'ai-step-config')).toBe(true);
	});

	it('rejects an ai step missing timeout', () => {
		const spec = asMutableSpec('nudge-talks-to-mom.factory.json');
		const aiStep = (spec.steps as Array<Record<string, unknown>>).find((s) => s.kind === 'ai')!;
		delete (aiStep.ai as Record<string, unknown>).timeoutMs;
		const result = validator.validate(spec);
		expect(result.valid).toBe(false);
		expect(result.issues.some((issue) => issue.rule === 'ai-step-config')).toBe(true);
	});
});

describe('FactorySpecValidator graph and permission rules', () => {
	it('rejects a tool on an AI step that is not a declared code step', () => {
		const spec = clone(loadFixture('nudge-talks-to-mom.factory.json'));
		const aiStep = spec.steps.find((s) => s.kind === 'ai');
		if (aiStep?.kind === 'ai') aiStep.ai.tools.push('undeclaredTool', 'liveConversation');
		const result = validator.validate(spec);
		expect(result.valid).toBe(false);
		expect(result.issues.filter((issue) => issue.rule === 'ai-tool-not-code-step')).toHaveLength(2);
	});

	it('rejects an after or join naming a missing step', () => {
		const spec = clone(loadFixture('nudge-talks-to-mom.factory.json'));
		spec.steps[0].after = ['ghostStep'];
		spec.steps[5].join = ['dialRecipient', 'missingJoinStep'];
		const result = validator.validate(spec);
		expect(result.valid).toBe(false);
		expect(result.issues.filter((issue) => issue.rule === 'missing-step-reference')).toHaveLength(
			2
		);
	});

	it('rejects a cycle in step dependencies', () => {
		const spec = clone(loadFixture('door-lock.factory.json'));
		spec.steps[0].after = ['recordEvent'];
		const result = validator.validate(spec);
		expect(result.valid).toBe(false);
		expect(result.issues.some((issue) => issue.rule === 'cycle')).toBe(true);
	});

	it('rejects an outside action with no declared permission', () => {
		const spec = clone(loadFixture('door-lock.factory.json'));
		spec.steps[1].outsideActions = ['hardware:actuate', 'email:send'];
		const result = validator.validate(spec);
		expect(result.valid).toBe(false);
		expect(result.issues.some((issue) => issue.rule === 'missing-permission')).toBe(true);
	});
});

describe('FactorySpecValidator placement and Milestone 2 rules', () => {
	it('rejects a placement outside client|server|host:<name>', () => {
		const spec = asMutableSpec('door-lock.factory.json');
		(spec.steps as Array<Record<string, unknown>>)[0].placement = 'edge-worker';
		const result = validator.validate(spec);
		expect(result.valid).toBe(false);
		expect(result.issues.some((issue) => issue.rule === 'invalid-placement')).toBe(true);
	});

	it('refuses Milestone 2 keys with a message naming Wayfinder map #1235', () => {
		const topResult = validator.validate({
			...clone(loadFixture('door-lock.factory.json')),
			locks: ['door:front']
		});
		expect(topResult.valid).toBe(false);
		expect(topResult.issues[0]?.rule).toBe('milestone-2-key');
		expect(topResult.errors[0]).toContain('#1235');

		const stepSpec = asMutableSpec('nudge-talks-to-mom.factory.json');
		(stepSpec.steps as Array<Record<string, unknown>>)[0].approvalWait = { channel: 'cos' };
		const stepResult = validator.validate(stepSpec);
		expect(stepResult.valid).toBe(false);
		expect(stepResult.issues[0]?.rule).toBe('milestone-2-key');
		expect(stepResult.errors[0]).toContain('#1235');
	});
});
