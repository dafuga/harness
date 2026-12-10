import { afterEach, expect, it, vi } from 'vitest';
import type { MuseMetaAdapter } from '../packages/factory-runtime/src';
import {
	createBuildLiveCaller,
	mockStepCode,
	runFactoryBuild
} from '../src/commands/development-tooling/factory-command/factoryBuildRunner';
import { factoryRepos } from './support/factories/factoryDesignRepo';
import { approvedPlanRepo, readDoorLockPlan } from './support/factories/factoryBuildRepo';
import { createFakeIssueOpener } from '../src/commands/development-tooling/factory-command/factoryBuildIssue';
import { createFakePrRunner } from '../src/services/development-tooling/factory-pr-service/openFactoryPr';
import { z } from 'zod';

const repos = factoryRepos();
afterEach(() => repos.cleanup());

it('caps build-factory ladder at muse-ember-1.1 via maxModel or HARNESS_FACTORY_MAX_MODEL with zero Claude fallback', async () => {
	const root = await approvedPlanRepo(repos.make('factory-build-cap-'));
	const models: string[] = [];
	const receipt = await runFactoryBuild('DoorLock', {
		root,
		maxModel: 'muse-ember-1.1',
		issueOpener: createFakeIssueOpener(),
		prRunner: createFakePrRunner(''),
		modelCaller: async (req) => {
			models.push(req.model);
			return { model: req.model, costUsd: 0.001, data: { code: '' } };
		}
	});
	expect(receipt.status).toBe('failed');
	expect(models.length).toBeGreaterThan(0);
	expect(models.every((m) => m === 'muse-ember-1.1')).toBe(true);
});

it('retries Muse schema failures (E_MUSE_BAD_OUTPUT) on the same rung and strips code fences', async () => {
	const root = await approvedPlanRepo(repos.make('factory-build-muse-retry-'));
	const plan = readDoorLockPlan(root);
	let firstPartCalls = 0;
	const firstUnit = plan.parts.find((p) => p.stepId === 'read-sensor')!.unitId;
	const models: string[] = [];
	const receipt = await runFactoryBuild('DoorLock', {
		root,
		maxModel: 'muse-ember-1.1',
		issueOpener: createFakeIssueOpener(),
		prRunner: createFakePrRunner(''),
		modelCaller: async (req) => {
			models.push(req.model);
			if (req.unitId === firstUnit && firstPartCalls === 0) {
				firstPartCalls += 1;
				throw Object.assign(new Error('E_MUSE_BAD_OUTPUT: invalid JSON'), {
					code: 'E_MUSE_BAD_OUTPUT'
				});
			}
			const part = plan.parts.find((p) => p.unitId === req.unitId)!;
			return {
				model: req.model,
				costUsd: 0.001,
				data: { code: `\`\`\`ts\n${mockStepCode(part)}\n\`\`\`` }
			};
		}
	});
	expect(receipt.status).toBe('complete');
	expect(firstPartCalls).toBe(1);
	expect(models.every((m) => m === 'muse-ember-1.1')).toBe(true);
});

it('createBuildLiveCaller routes muse-* models to MuseMetaAdapter', async () => {
	const callStructured = vi.fn(async () => ({
		model: 'muse-ember-1.1',
		costUsd: 0.002,
		data: { code: 'export async function executeX() { return {}; }' }
	}));
	const fakeMuse = { callStructured } as unknown as MuseMetaAdapter;
	const caller = createBuildLiveCaller(process.cwd(), fakeMuse);
	const res = await caller({
		role: 'code',
		unitId: 'u_test',
		model: 'muse-ember-1.1',
		effort: 'medium',
		prompt: 'write code',
		schema: z.object({ code: z.string() }),
		maxBudgetUsd: 0.5
	});
	expect(callStructured).toHaveBeenCalledTimes(1);
	expect(res.model).toBe('muse-ember-1.1');
	expect(res.costUsd).toBe(0.002);
});
