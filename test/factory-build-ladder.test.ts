import { afterEach, expect, it } from 'vitest';
import type { MuseMetaAdapter } from '../packages/factory-runtime/src';
import {
	FACTORY_BUILD_MODEL,
	FACTORY_BUILD_MODEL_LADDER,
	createBuildLiveCaller,
	mockStepCode,
	runFactoryBuild
} from '../src/commands/development-tooling/factory-command/factoryBuildRunner';
import type { FactoryBuildModelRequest } from '../src/commands/development-tooling/factory-command/factoryBuild.types';
import { createFakeIssueOpener } from '../src/commands/development-tooling/factory-command/factoryBuildIssue';
import { createFakePrRunner } from '../src/services/development-tooling/factory-pr-service/openFactoryPr';
import { approvedPlanRepo, readDoorLockPlan } from './support/factories/factoryBuildRepo';
import { factoryRepos } from './support/factories/factoryDesignRepo';

const repos = factoryRepos();
afterEach(() => repos.cleanup());

it('starts on muse-ember-1.1 and stops at --max-model without calling Claude', async () => {
		const root = await approvedPlanRepo(repos.make('factory-build-ladder-cap-'));
		const parts = readDoorLockPlan(root).parts;
		expect(FACTORY_BUILD_MODEL).toBe('muse-ember-1.1');
		expect(FACTORY_BUILD_MODEL_LADDER[0].model).toBe('muse-ember-1.1');
		const seen: string[] = [];
		const receipt = await runFactoryBuild('DoorLock', {
			root,
			parts: 1,
			maxModel: 'muse-ember-1.1',
			prRunner: createFakePrRunner(''),
			issueOpener: createFakeIssueOpener(),
			modelCaller: async (req: FactoryBuildModelRequest) => {
				seen.push(req.model);
				const part = parts.find((p) => p.unitId === req.unitId)!;
				return { model: req.model, costUsd: 0.01, data: { code: mockStepCode(part) } };
			}
		});
		expect(receipt.status).toBe('partial');
		expect(seen).toEqual(['muse-ember-1.1']);
		expect(seen.some((m) => m.startsWith('claude-'))).toBe(false);
	});

	it('retries Muse schema failures on Ember before failing when capped at Ember', async () => {
		const root = await approvedPlanRepo(repos.make('factory-build-ladder-retry-'));
		const parts = readDoorLockPlan(root).parts;
		const calls: string[] = [];
		const receipt = await runFactoryBuild('DoorLock', {
			root,
			parts: 1,
			maxModel: 'muse-ember-1.1',
			prRunner: createFakePrRunner(''),
			issueOpener: createFakeIssueOpener(),
			modelCaller: async (req: FactoryBuildModelRequest) => {
				calls.push(req.model);
				if (calls.length === 1) {
					throw Object.assign(new Error('E_MUSE_BAD_OUTPUT: missing code'), {
						code: 'E_MUSE_BAD_OUTPUT'
					});
				}
				const part = parts.find((p) => p.unitId === req.unitId)!;
				return { model: req.model, costUsd: 0.01, data: { code: mockStepCode(part) } };
			}
		});
		expect(receipt.status).toBe('partial');
		expect(calls).toEqual(['muse-ember-1.1', 'muse-ember-1.1']);
	});

	it('routes muse-* models through MuseMetaAdapter in createBuildLiveCaller', async () => {
		const received: string[] = [];
		const fakeMuse = {
			callStructured: async (req: { model: string }) => {
				received.push(req.model);
				return { model: req.model, costUsd: 0.005, data: { code: 'export async function x() {}' } };
			}
		} as unknown as MuseMetaAdapter;
		const caller = createBuildLiveCaller(process.cwd(), fakeMuse);
		const res = await caller({
			role: 'code',
			unitId: 'u1',
			model: 'muse-ember-1.1',
			effort: 'medium',
			prompt: 'write code',
			schema: {} as never,
			maxBudgetUsd: 0.5
		});
	expect(received).toEqual(['muse-ember-1.1']);
	expect(res.costUsd).toBe(0.005);
});
