import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import {
	FactoryRunLog,
	type FactoryRunSummary,
	type FactorySpec
} from '../../../packages/factory-runtime/src';
import { runFactoryBuild } from '../../../src/commands/development-tooling/factory-command/factoryBuildRunner';
import { loadDoorLockFixture } from './doorLockFixture';
import { approvedPlanRepo } from './factoryBuildRepo';

export const sonnetHigh = { model: 'claude-sonnet-5-5', effort: 'high' } as const;
export const DECIDE = 'decide-unlock';
export const DOOR_LOCK_DESIGN = 'designs/factories/DoorLock/factory.json';
export const DECIDE_CODE = `output/built-factories/DoorLock/steps/${DECIDE}/${DECIDE}.ts`;

/** DoorLock with its AI step `decide-unlock` on Sonnet 5.5 high. */
export function sonnetDoorLock(): FactorySpec {
	const spec = loadDoorLockFixture();
	for (const step of spec.steps) {
		if (step.kind === 'ai') step.ai = { ...step.ai, ...sonnetHigh };
	}
	return spec;
}

/** One good recorded run: every step passed, decide-unlock cost $0.05 and took 4s. */
export function goodRun(spec: FactorySpec, index: number): FactoryRunSummary {
	return {
		factory: 'DoorLock',
		runId: `good-${index}`,
		mode: 'mock',
		commit: 'abc',
		recordedAt: '2026-12-08T16:00:00.000Z',
		status: 'passed',
		spentUsd: 0.05,
		steps: spec.steps.map((step) => ({
			stepId: step.id,
			kind: step.kind,
			...(step.kind === 'ai' ? { model: step.ai.model, effort: step.ai.effort } : {}),
			status: 'passed' as const,
			branches: 1,
			attempts: 1,
			costUsd: step.kind === 'ai' ? 0.05 : 0,
			durationMs: step.kind === 'ai' ? 4000 : 100
		}))
	};
}

/**
 * Approve, plan and build (mock) Sonnet DoorLock, then record `runs` good runs, so
 * decide-unlock needs optimization once `runs` reaches three.
 */
export async function optimizeRepo(root: string, runs = 3): Promise<string> {
	const spec = sonnetDoorLock();
	await approvedPlanRepo(root, spec);
	const build = await runFactoryBuild('DoorLock', { root, mock: true });
	if (build.status !== 'complete') throw new Error('mock DoorLock build failed');
	const log = new FactoryRunLog(root, 'DoorLock');
	for (let index = 0; index < runs; index += 1) await log.append(goodRun(spec, index));
	return root;
}

/** Replace the built decide-unlock code with code that throws on every row. */
export function breakDecideCode(root: string): void {
	writeFileSync(
		join(root, DECIDE_CODE),
		'export async function executeDecideUnlock(): Promise<Record<string, unknown>> {\n\tthrow new Error("broken");\n}\n'
	);
}
