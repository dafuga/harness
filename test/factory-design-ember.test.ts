import { afterEach, expect, it, vi } from 'vitest';
import { DESIGN_STEP_MUSE_TEMPERATURE, MuseMetaAdapter } from '../packages/factory-runtime/src';
import { structuredDesignCall } from '../src/adapters/agents-providers/module-task-runner-adapter/structuredDesignCall';
import {
	createFakeAskNotifier,
	runFactoryDesign
} from '../src/commands/planning-collaboration/design-command/factoryDesignRunner';
import { loadDoorLockFixture } from './support/factories/doorLockFixture';
import { DOOR_LOCK_BRIEF, factoryRepos } from './support/factories/factoryDesignRepo';

vi.mock('../src/adapters/agents-providers/module-task-runner-adapter/structuredDesignCall', () => ({
	structuredDesignCall: vi.fn(async () => ({ model: 'paid', costUsd: 1, data: {} }))
}));

const repos = factoryRepos();
afterEach(() => {
	repos.cleanup();
	vi.mocked(structuredDesignCall).mockClear();
});

it('honors maxModel and HARNESS_FACTORY_MAX_MODEL with muse-ember-1.1 and zero Claude calls', async () => {
	const root = repos.make();
	const seen: Array<{ model: string; effort: string }> = [];
	const receipt = await runFactoryDesign('DoorLock', {
		root,
		goal: DOOR_LOCK_BRIEF,
		item: 'it-ember',
		maxModel: 'muse-ember-1.1',
		skipPngRender: true,
		notifier: createFakeAskNotifier(),
		modelCaller: async (req) => {
			seen.push({ model: req.model, effort: req.effort });
			return { model: req.model, costUsd: 0.01, data: loadDoorLockFixture() };
		}
	});
	expect(seen).toEqual([{ model: 'muse-ember-1.1', effort: 'medium' }]);
	expect(receipt.model).toBe('muse-ember-1.1');
	expect(receipt.effort).toBe('medium');
	expect(vi.mocked(structuredDesignCall)).not.toHaveBeenCalled();
});

it('passes DESIGN_STEP_MUSE_TEMPERATURE (0.2) to MuseMetaAdapter in live design calls', async () => {
	const root = repos.make();
	const spy = vi.spyOn(MuseMetaAdapter.prototype, 'callStructured').mockResolvedValue({
		model: 'muse-ember-1.1',
		data: loadDoorLockFixture(),
		rawText: '{}',
		usage: { inputTokens: 10, cachedInputTokens: 0, outputTokens: 10 },
		costUsd: 0.01,
		spend: {
			spentUsd: 0.01,
			capUsd: 10,
			remainingUsd: 9.99,
			warningThresholdUsd: 8,
			capWarning: false,
			capReached: false
		}
	});
	try {
		await runFactoryDesign('DoorLock', {
			root,
			goal: DOOR_LOCK_BRIEF,
			item: 'it-ember-temp',
			maxModel: 'muse-ember-1.1',
			skipPngRender: true,
			notifier: createFakeAskNotifier()
		});
		expect(spy).toHaveBeenCalledWith(
			expect.objectContaining({
				model: 'muse-ember-1.1',
				temperature: DESIGN_STEP_MUSE_TEMPERATURE
			})
		);
	} finally {
		spy.mockRestore();
	}
});
