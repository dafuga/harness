import { afterEach, expect, it, vi } from 'vitest';
import type { MuseMetaAdapter } from '../packages/factory-runtime/src';
import { structuredDesignCall } from '../src/adapters/agents-providers/module-task-runner-adapter/structuredDesignCall';
import { resolveDesignModelLadder } from '../src/commands/planning-collaboration/design-command/factoryDesignDraw';
import {
	FACTORY_DESIGN_EFFORT,
	FACTORY_DESIGN_MODEL,
	FACTORY_DESIGN_MODEL_LADDER,
	createDesignLiveCaller,
	createFakeAskNotifier,
	runFactoryDesign
} from '../src/commands/planning-collaboration/design-command/factoryDesignRunner';
import { loadDoorLockFixture } from './support/factories/doorLockFixture';
import {
	DOOR_LOCK_BRIEF,
	brokenDraft,
	factoryRepos,
	scriptedCaller
} from './support/factories/factoryDesignRepo';

vi.mock('../src/adapters/agents-providers/module-task-runner-adapter/structuredDesignCall', () => ({
	structuredDesignCall: vi.fn(async () => ({
		model: 'claude-haiku-5-5',
		costUsd: 0.05,
		data: loadDoorLockFixture()
	}))
}));

const repos = factoryRepos();
afterEach(() => {
	repos.cleanup();
	vi.mocked(structuredDesignCall).mockClear();
});

it('defaults harness design factory to the Ember -> Haiku max -> Sonnet medium ladder', () => {
	expect(FACTORY_DESIGN_MODEL).toBe('muse-ember-1.1');
	expect(FACTORY_DESIGN_EFFORT).toBe('medium');
	expect(FACTORY_DESIGN_MODEL_LADDER.map((r) => `${r.model}:${r.effort}`)).toEqual([
		'muse-ember-1.1:medium',
		'claude-haiku-5-5:max',
		'claude-sonnet-5-5:medium'
	]);
});

it('resolves --max-model, --model, and HARNESS_FACTORY_MAX_MODEL caps cleanly', () => {
	expect(resolveDesignModelLadder({ maxModel: 'muse-ember-1.1' })).toEqual([
		{ model: 'muse-ember-1.1', effort: 'medium' }
	]);
	expect(
		resolveDesignModelLadder({ env: { HARNESS_FACTORY_MAX_MODEL: 'muse-ember-1.1' } }).map(
			(r) => r.model
		)
	).toEqual(['muse-ember-1.1']);
	expect(resolveDesignModelLadder({ model: 'muse-ember-1.1:medium' }).map((r) => r.model)).toEqual([
		'muse-ember-1.1'
	]);
	expect(() => resolveDesignModelLadder({ maxModel: 'unknown-model' })).toThrow(
		/invalid-max-model/
	);
});

it('routes muse-* calls through MuseMetaAdapter and claude-* through structuredDesignCall', async () => {
	const callStructured = vi.fn(async () => ({
		model: 'muse-ember-1.1',
		costUsd: 0.002,
		data: loadDoorLockFixture(),
		rawText: '{}',
		usage: { inputTokens: 100, cachedInputTokens: 0, outputTokens: 200 },
		spend: { spentUsd: 0.002, capUsd: 10, remainingUsd: 9.998 }
	}));
	const fakeMuse = { callStructured } as unknown as MuseMetaAdapter;
	const caller = createDesignLiveCaller(process.cwd(), fakeMuse);

	const museRes = await caller({
		role: 'draw',
		model: 'muse-ember-1.1',
		effort: 'medium',
		prompt: 'Draw DoorLock',
		schema: { safeParse: () => ({ success: true, data: {} }) } as never,
		maxBudgetUsd: 0.5
	});
	expect(museRes.model).toBe('muse-ember-1.1');
	expect(callStructured).toHaveBeenCalledTimes(1);
	expect(structuredDesignCall).not.toHaveBeenCalled();

	const claudeRes = await caller({
		role: 'draw',
		model: 'claude-haiku-5-5',
		effort: 'max',
		prompt: 'Draw DoorLock',
		schema: { safeParse: () => ({ success: true, data: {} }) } as never,
		maxBudgetUsd: 0.5
	});
	expect(claudeRes.model).toBe('claude-haiku-5-5');
	expect(structuredDesignCall).toHaveBeenCalledTimes(1);
});

it('caps the ladder at muse-ember-1.1 when --max-model is set and never falls back to Claude', async () => {
	const scripted = scriptedCaller([new Error('ember temporary error')]);
	await expect(
		runFactoryDesign('DoorLock', {
			root: repos.make(),
			goal: DOOR_LOCK_BRIEF,
			item: 'it-1',
			maxModel: 'muse-ember-1.1',
			notifier: createFakeAskNotifier(),
			skipPngRender: true,
			modelCaller: scripted.caller
		})
	).rejects.toThrow(/model-failed/);
	expect(scripted.calls.map((c) => c.model)).toEqual(['muse-ember-1.1']);
	expect(structuredDesignCall).not.toHaveBeenCalled();
});

it('climbs from Ember to Haiku max when Ember fails and succeeds on the next rung', async () => {
	const scripted = scriptedCaller([
		new Error('ember down'),
		{ data: loadDoorLockFixture(), costUsd: 0.04 }
	]);
	const receipt = await runFactoryDesign('DoorLock', {
		root: repos.make(),
		goal: DOOR_LOCK_BRIEF,
		item: 'it-1',
		notifier: createFakeAskNotifier(),
		skipPngRender: true,
		modelCaller: scripted.caller
	});
	expect(scripted.calls.map((c) => [c.role, c.model, c.effort])).toEqual([
		['draw', 'muse-ember-1.1', 'medium'],
		['draw', 'claude-haiku-5-5', 'max']
	]);
	expect(receipt.model).toBe('claude-haiku-5-5');
	expect(receipt.effort).toBe('max');
	expect(receipt.costUsd).toBe(0.04);
	expect(receipt.modelCalls).toHaveLength(1);
});

it('includes the factory.json schema in Muse prompts and lets self-fix repair an Ember draft', async () => {
	const scripted = scriptedCaller([
		{ data: brokenDraft(), costUsd: 0.002 },
		{ data: loadDoorLockFixture(), costUsd: 0.002 }
	]);
	const receipt = await runFactoryDesign('DoorLock', {
		root: repos.make(),
		goal: DOOR_LOCK_BRIEF,
		item: 'it-1',
		maxModel: 'muse-ember-1.1',
		notifier: createFakeAskNotifier(),
		skipPngRender: true,
		modelCaller: scripted.caller
	});
	expect(scripted.calls.map((c) => [c.role, c.model])).toEqual([
		['draw', 'muse-ember-1.1'],
		['self-fix', 'muse-ember-1.1']
	]);
	expect(scripted.calls[0].prompt).toContain('"schemaVersion"');
	expect(receipt.selfFixRounds).toBe(1);
	expect(receipt.model).toBe('muse-ember-1.1');
});

it('runs --mock with --max-model muse-ember-1.1 at 0 paid calls', async () => {
	const receipt = await runFactoryDesign('DoorLock', {
		root: repos.make(),
		goal: DOOR_LOCK_BRIEF,
		item: 'it-1',
		mock: true,
		maxModel: 'muse-ember-1.1',
		skipPngRender: true
	});
	expect(receipt.mode).toBe('MOCK');
	expect(receipt.model).toBe('muse-ember-1.1');
	expect(receipt.effort).toBe('medium');
	expect(receipt.paidCalls).toBe(0);
	expect(receipt.costUsd).toBe(0);
	expect(structuredDesignCall).not.toHaveBeenCalled();
});
