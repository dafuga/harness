import { afterEach, expect, it, vi } from 'vitest';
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
