import { vi } from 'vitest';
import { adoptKeptPart } from '../../../src/commands/development-tooling/build-command/buildAdopt';
import type { AdoptEffects } from '../../../src/commands/development-tooling/build-command/buildAdopt.types';
import type {
	BuildJudge,
	TaskBuildPorts
} from '../../../src/commands/development-tooling/build-command/buildTask.types';
import type { PartReport } from '../../../src/commands/development-tooling/build-command/part-tester/partTester.types';
import { buildPlanFixture, receiptFixture } from './buildTaskFixture';

export const kept = 'c'.repeat(40);
export const judge: BuildJudge = { rows: 'output/rows.json', hash: 'h'.repeat(64), out: '/out' };
export const row = { actor: 'worker', detail: 'tried', minutes: 1 };

/** A coder that fails the test when anything reaches it: adoption pays for no turn. */
const coder = () => vi.fn(() => Promise.reject(new Error('the coder was called')));

function report(verdict: PartReport['verdict']): PartReport {
	const strict = { row: 'picture', check: 'ink', expected: '15%', seen: '18%' };
	const eye = { model: 'claude-sonnet-5-5', effort: 'high', costUsd: 0.01, key: 'k' };
	return {
		...{ part: 'Pill', kind: 'component', target: 'Pill.svelte', rows: 3 },
		...(verdict === 'pass'
			? { verdict, failures: [], tolerated: [strict] }
			: { verdict, failures: [strict] }),
		eyeReview: {
			...eye,
			verdict: verdict === 'pass' ? 'too-strict' : 'real',
			reason: verdict === 'pass' ? 'The same to a person.' : 'The heading is heavier.'
		}
	} as unknown as PartReport;
}

/** A build whose Pill failed its tester on every step of its ladder, its last candidate kept. */
function failedBuild() {
	const receipt = receiptFixture();
	receipt.status = 'build-blocked';
	receipt.costUsd = 0.04;
	const pill = receipt.taskBuild!.parts.find((part) => part.name === 'Pill')!;
	pill.module = 'hub.component.pill';
	pill.checkpoint = kept;
	pill.stages = [
		{ ...row, stage: 'contracts', result: 'pass', costUsd: 0 },
		...(['haiku-write-1', 'haiku-write-2', 'haiku-write-3'] as const).flatMap((step) => [
			{
				...row,
				stage: 'code' as const,
				result: 'fail' as const,
				cause: 'code' as const,
				step,
				turns: 2,
				costUsd: 0.01
			},
			{
				...row,
				stage: 'tester' as const,
				result: 'fail' as const,
				cause: 'contract' as const,
				step,
				costUsd: 0
			}
		])
	];
	return { receipt, pill };
}

export function rig(verdict: PartReport['verdict'] = 'pass', over: Partial<AdoptEffects> = {}) {
	const { receipt, pill } = failedBuild();
	const calls: string[] = [];
	const coders = { work: coder(), add: coder(), retry: coder(), feature: coder() };
	const ports = {
		...coders,
		judge: vi.fn(async () => judge),
		forget: vi.fn(async () => void calls.push('forget')),
		source: vi.fn(async () => undefined as string | undefined),
		land: vi.fn(async () => 'landed1'),
		now: () => 0
	} as unknown as TaskBuildPorts;
	const effects: AdoptEffects = {
		has: async () => true,
		changed: async () => [],
		companions: async () => [],
		restore: async (source, files) => void calls.push(`restore ${source} ${files.join(' ')}`),
		check: vi.fn(async () => (calls.push('check'), verdict === 'pass')),
		report: async () => report(verdict),
		...over
	};
	const save = vi.fn(async () => undefined);
	const run = { receipt, plan: buildPlanFixture(), ports, effects, save };
	return { run, pill, calls, coders, ports, effects, save };
}

export const adopt = (made: ReturnType<typeof rig>, request = {}) =>
	adoptKeptPart(made.run, { part: 'Pill', ...request });
