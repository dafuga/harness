import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { handOffPart } from '../../../src/commands/development-tooling/build-command/buildFailureHandoff';
import type { FailureSort } from '../../../src/commands/development-tooling/build-command/buildFailureSort.types';
import { runTaskBuild } from '../../../src/commands/development-tooling/build-command/buildTaskStages';
import type {
	TaskBuildPorts,
	WorkerOutcome
} from '../../../src/commands/development-tooling/build-command/buildTask.types';
import { withTempDir } from '../../support/temporary';
import { buildPlanFixture, fakePorts, receiptFixture } from './buildTaskFixture';
import { registryBuild, registryRow } from './componentRegistryFixture';

// Mock mode: every effect here is a fake and the switch is on, so no model is ever paid.
beforeEach(() => void vi.stubEnv('HARNESS_BUILD_MOCK', '1'));
afterEach(() => void vi.unstubAllEnvs());

const hostFault = {
	status: 'failed' as const,
	error: 'Target page, context or browser has been closed',
	checkPassed: false,
	costUsd: 0,
	turns: 0,
	checkpoint: undefined
};
const spent = {
	status: 'failed',
	error: 'Declared task check failed after 2 rounds.',
	checkPassed: false,
	turns: 2
};

/** A build whose Pill worker does as `pill` says, turn by turn; the sorts handed over are kept. */
function pillBuild(pill: (turn: number) => Partial<WorkerOutcome>) {
	let turn = 0;
	const fake = fakePorts((module) => (module === 'hub.Pill' ? pill(turn++) : {}));
	const sorts: [string, FailureSort][] = [];
	fake.ports.handoff = async ({ part, sort }) => {
		sorts.push([part.component, sort]);
		return { evidence: `/evidence/${part.component}` };
	};
	const receipt = receiptFixture();
	const run = () => runTaskBuild(receipt, buildPlanFixture(), fake.ports, async () => undefined);
	const part = () => receipt.taskBuild!.parts.find((row) => row.component === 'Pill')!;
	const worked = () => fake.calls.filter((call) => /^work \S+ hub\.Pill /.test(call)).length;
	return { fake, sorts, receipt, run, part, worked };
}

/** Fixed rows for the build, and a kept candidate whose second look answers `verdict`. */
function judging(ports: TaskBuildPorts, verdict: 'pass' | 'fail', roles: string[] = []) {
	const rows = roles.map((role, index) => ({
		...{ id: `e${index}`, kind: 'control', role, value: role }
	}));
	const plan = buildPlanFixture();
	const names = [...plan.main, ...plan.shared].map((part) => part.name);
	const parts = [...names, plan.name].map((part) => ({ part, rows: part === 'Pill' ? rows : [] }));
	const fixed = JSON.stringify({ parts, page: [] });
	const source = ports.source;
	const checks: string[][] = [];
	Object.assign(ports, {
		judge: async () => ({ rows: 'rows.json', hash: 'ab12', out: '/tested' }),
		source: async (path: string) => (path === 'rows.json' ? fixed : source(path)),
		verdict: async (_: unknown, part: { component: string }) =>
			part.component === 'Pill' ? undefined : '3 rows seen',
		kept: {
			has: async () => true,
			changed: async () => [],
			companions: async () => [],
			restore: async () => undefined,
			check: async (argv: string[]) => (checks.push(argv), verdict === 'pass'),
			report: async () =>
				checks.length ? { verdict, rows: 3, failures: [], notes: [], part: 'Pill' } : undefined
		}
	});
	return checks;
}

describe('a tester or host fault', () => {
	test('runs a never coded part again for free, with no doctor hand-off', async () => {
		const build = pillBuild((turn) => (turn ? { turns: 1 } : hostFault));
		const result = await build.run();
		expect(result.status).toBe('built');
		expect(build.sorts).toEqual([]);
		expect(build.worked()).toBe(2);
		expect(build.part().sorted).toMatchObject({ kind: 'host', action: 'rejudge', freeUsed: true });
		expect(build.fake.notes.join('\n')).toContain('free rejudge: it runs again');
		expect(result.costUsd).toBe(result.taskBuild!.parts.length * 0.5);
	});

	test('prepares the build again when the browser was lost while preparing it', async () => {
		const build = pillBuild(() => ({ turns: 1 }));
		let looks = 0;
		build.fake.ports.judge = async () => {
			if (!looks++) throw new Error('launch: Target page, context or browser has been closed');
			return undefined;
		};
		expect((await build.run()).status).toBe('built');
		expect(looks).toBe(2);
		expect(build.sorts).toEqual([]);
	});

	test('is given one free run only: a fault that stays is escalated once', async () => {
		const build = pillBuild(() => hostFault);
		expect((await build.run()).status).toBe('build-blocked');
		expect(build.worked()).toBe(2);
		expect(build.sorts).toMatchObject([['Pill', { kind: 'host', action: 'escalate' }]]);
		// A continue runs the stuck part again by itself, and no second free run follows.
		await build.run();
		expect(build.worked()).toBe(3);
		expect(build.sorts.map(([, sort]) => sort.action)).toEqual(['escalate', 'escalate']);
	});

	test('judges a kept candidate again with no coder turn, and lands a pass', async () => {
		const build = pillBuild(() => spent);
		const checks = judging(build.fake.ports, 'pass');
		const result = await build.run();
		expect(checks).toHaveLength(1);
		expect(result.status).toBe('built');
		// The part climbed its whole ladder, then the kept candidate was judged again for free.
		expect(build.worked()).toBe(3);
		expect(build.sorts).toEqual([]);
		expect(build.part().stages.at(-1)).toMatchObject({
			actor: 'harness build adopt',
			result: 'pass'
		});
		expect(build.part().landed).toBeDefined();
	});

	test('escalates with the reason when the rejudge is refused', async () => {
		const build = pillBuild(() => spent);
		judging(build.fake.ports, 'pass');
		build.fake.ports.kept!.has = async () => false;
		await build.run();
		expect(build.sorts).toMatchObject([['Pill', { action: 'escalate' }]]);
		expect(build.sorts[0][1].why).toContain('the rejudge was refused');
	});
});

describe('a failed part the code can name', () => {
	test('asks for a split when it holds two kinds of control and the rejudge does not clear it', async () => {
		const build = pillBuild(() => spent);
		judging(build.fake.ports, 'fail', ['button', 'link']);
		await build.run();
		expect(build.worked()).toBe(3);
		expect(build.sorts).toMatchObject([['Pill', { rule: 'Spent 6', action: 'split' }]]);
		expect(build.fake.notes.join('\n')).toMatch(
			/Pill: oversized failure \(Spent 6\): split request/
		);
	});

	test('escalates real rows that fail after every ladder step', async () => {
		const build = pillBuild(() => ({ checkPassed: false, turns: 2 }));
		await build.run();
		expect(build.sorts).toMatchObject([['Pill', { rule: 'Spent 7', action: 'escalate' }]]);
		expect(build.part().sorted?.rows).toBe(build.part().stages.length);
	});

	test('turns an existing component that differs and cannot extend into a variant request', async () => {
		const sorts: FailureSort[] = [];
		const pin = { branch: 'build/integration-4dec', commit: 'c0de10' };
		const built = await registryBuild({
			rows: [registryRow('PageHeader', 'bgpgkd', pin), registryRow('StatusChip', 'xy6k6y', pin)],
			judged: (part) =>
				part.component === 'StatusChip'
					? { passed: false, detail: 'e77 [style] expected: padding 4px; seen: padding 8px' }
					: { passed: true, detail: '' },
			outcome: (module) =>
				module === 'hub.StatusChip' ? { status: 'failed', checkPassed: false, turns: 1 } : {},
			change: async () => ({ cause: 'compat', detail: 'padding 8px user broke', ran: [] }),
			handoff: async ({ sort }) => (sorts.push(sort), { evidence: '/evidence/StatusChip' })
		});
		expect(sorts).toMatchObject([{ kind: 'reuse', action: 'variant-request' }]);
		expect(built.fake.notes.join('\n')).toContain('variant request for');
		expect(built.fake.notes.join('\n')).toContain('padding 8px');
	});
});

function handoffTracker(root: string, calls: string[][]) {
	const call = async (args: string[]) => {
		calls.push(args);
		if (args[0] === 'check') return JSON.stringify({ open: [], ignored: [] });
		return args[0] === 'add' ? JSON.stringify({ id: 'tf1unsort1' }) : '';
	};
	return (input: Parameters<NonNullable<TaskBuildPorts['handoff']>>[0]) =>
		handOffPart({ ...input, root }, { env: { HARNESS_BUILD_EVIDENCE_DIR: root }, call });
}

describe('unsortable failures open one tool-fix item and rerun after the fix', () => {
	test('an unsorted failure escalates once and reruns to a pass on continue', async () => {
		await withTempDir('act-unsorted-', async (root) => {
			let fixed = false;
			const receipt = receiptFixture();
			const calls: string[][] = [];
			const ports = (onFail: () => Partial<WorkerOutcome>) => {
				const fake = fakePorts((m) => (m === 'hub.Pill' && !fixed ? onFail() : { turns: 1 }));
				fake.ports.handoff = handoffTracker(root, calls);
				return fake;
			};
			const fail = () => ({
				...{ status: 'failed' as const, error: 'unknown tool glitch', turns: 0 },
				checkpoint: undefined
			});
			const blocked = await runTaskBuild(
				receipt,
				buildPlanFixture(),
				ports(fail).ports,
				async () => {}
			);
			expect(blocked.status).toBe('build-blocked');
			const pill = blocked.taskBuild!.parts.find((row) => row.component === 'Pill')!;
			expect(pill.sorted).toMatchObject({ rule: 'Spent 8', kind: 'unsorted', action: 'escalate' });
			expect(pill.handoff?.doctor).toBe('tf1unsort1');
			expect(calls.map((row) => row[0])).toEqual(['check', 'add', 'unlaunch', 'note']);
			fixed = true;
			const second = ports(() => ({ turns: 1 }));
			const built = await runTaskBuild(receipt, buildPlanFixture(), second.ports, async () => {});
			expect(built.status).toBe('built');
			expect(second.calls.filter((row) => /^work \S+ hub\.Pill /.test(row))).toHaveLength(1);
			expect(calls.map((row) => row[0])).toEqual(['check', 'add', 'unlaunch', 'note']);
		});
	});

	test('a repeated failure on continue notes the existing item without adding a second', async () => {
		await withTempDir('act-unsorted-repeat-', async (root) => {
			const receipt = receiptFixture();
			const calls: string[][] = [];
			const fail = {
				...{ status: 'failed' as const, error: 'unknown tool glitch', turns: 0 },
				checkpoint: undefined
			};
			const runOnce = () => {
				const fake = fakePorts((m) => (m === 'hub.Pill' ? fail : { turns: 1 }));
				fake.ports.handoff = handoffTracker(root, calls);
				return runTaskBuild(receipt, buildPlanFixture(), fake.ports, async () => {});
			};
			await runOnce();
			await runOnce();
			expect(calls.map((row) => row[0])).toEqual(['check', 'add', 'unlaunch', 'note', 'note']);
		});
	});
});
