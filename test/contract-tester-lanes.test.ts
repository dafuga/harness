import { spawnSync } from 'node:child_process';
import { rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, expect, test } from 'vitest';
import { computeCaseFileHash } from '../scripts/contract-tester';
import { suiteSchema } from '../scripts/contract-tester/caseSchema';
import { createFakeClock } from '../scripts/contract-tester/fakeClock';
import {
	ContractTimeoutError,
	createScriptedFakeProviders
} from '../scripts/contract-tester/fakeProvider';
import { runSuite } from '../scripts/contract-tester/runSuite';
import {
	failureCases,
	flowReplayCase,
	laneMutants,
	stateMachineSource,
	transitionCases
} from './support/contract-tester/stateMachineFixture';
import { createTempDirectory } from './support/temporary';

const root = fileURLToPath(new URL('../', import.meta.url));
const entry = join(root, 'scripts/contract-tester.ts');
let dir: string;

beforeAll(async () => {
	dir = await createTempDirectory('contract-tester-lanes-');
});
afterAll(() => rm(dir, { recursive: true, force: true }));

test('reusable fake clock drives timers deterministically with a recorded log and no real wait', async () => {
	const clock = createFakeClock(1000);
	const events: string[] = [];
	const cancelled = clock.setTimeout(() => events.push('cancelled'), 100);
	clock.setTimeout(() => events.push(`second@${clock.now()}`), 500);
	clock.setTimeout(async () => {
		events.push(`first@${clock.now()}`);
	}, 200);
	clock.clearTimeout(cancelled);
	expect(clock.pending()).toBe(2);
	const fired = await clock.advanceAsync(500);
	expect(fired).toBe(2);
	expect(clock.now()).toBe(1500);
	expect(events).toEqual(['first@1200', 'second@1500']);
	expect(clock.log().map((entry) => entry.kind)).toEqual([
		'schedule',
		'schedule',
		'schedule',
		'cancel',
		'advance',
		'fire',
		'fire'
	]);
	expect(() => clock.advance(-1)).toThrow(RangeError);
});

test('reusable fake providers script replies, errors and fake-clock timeouts and record callLog', async () => {
	const clock = createFakeClock(100);
	const harness = createScriptedFakeProviders(
		[
			{
				provider: 'billing',
				operation: 'Billing.charge',
				args: ['a', 10],
				expect: { value: 'ok' }
			},
			{
				provider: 'billing',
				operation: 'Billing.charge',
				args: ['b', 20],
				expect: { throws: { class: 'RangeError', message: 'bad amount' } }
			},
			{
				provider: 'billing',
				operation: 'Billing.charge',
				args: ['c', 30],
				expect: { timeout: { message: 'timed out', afterMs: 2500 } }
			}
		],
		{ clock }
	);
	const billing = harness.createProxy('billing', {
		charge: { operation: 'Billing.charge', async: true }
	}) as { charge: (id: string, amount: number) => Promise<string> };

	await expect(billing.charge('a', 10)).resolves.toBe('ok');
	await expect(billing.charge('b', 20)).rejects.toThrow(RangeError);
	await expect(billing.charge('c', 30)).rejects.toThrow(ContractTimeoutError);
	expect(() => harness.check()).not.toThrow();
	expect(clock.now()).toBe(2600);
	expect(harness.callLog()).toEqual([
		{
			seq: 1,
			provider: 'billing',
			operation: 'Billing.charge',
			args: ['a', 10],
			outcome: 'value',
			atMs: 100
		},
		{
			seq: 2,
			provider: 'billing',
			operation: 'Billing.charge',
			args: ['b', 20],
			outcome: 'throws',
			atMs: 100
		},
		{
			seq: 3,
			provider: 'billing',
			operation: 'Billing.charge',
			args: ['c', 30],
			outcome: 'timeout',
			atMs: 100
		}
	]);
});

test('suiteSchema accepts transition, flow-replay and failure rows and rejects invalid shapes', () => {
	const target = { source: 'src/helpers/strings/case.ts', export: 'toKebabCase' };
	const valid = {
		schemaVersion: 1,
		modules: [
			{
				unit: 'function.case',
				cases: [
					{ id: 't1', kind: 'transition', target, from: 'a', event: 'go', expect: { state: 'b' } },
					{
						id: 'f1',
						kind: 'flow-replay',
						target,
						steps: [{ args: [{ value: 'x' }], expect: { value: 'x' } }]
					},
					{
						id: 'fail1',
						kind: 'failure',
						fault: 'timeout',
						target,
						input: { args: [{ value: 'x' }] },
						fakes: [
							{
								provider: 'fixture.dep',
								operation: 'Dep.run',
								args: [],
								expect: { timeout: { afterMs: 500 } }
							}
						],
						expect: { value: 'fallback' }
					}
				]
			}
		]
	};
	expect(suiteSchema.safeParse(valid).success).toBe(true);
	const badFault = structuredClone(valid);
	(badFault.modules[0].cases[2] as { fault: string }).fault = 'unknown';
	expect(suiteSchema.safeParse(badFault).success).toBe(false);
});

test('worked state-machine example passes transition, flow-replay and failure lanes with recorded logs', async () => {
	const path = join(dir, 'order-workflow.ts');
	await writeFile(path, stateMachineSource);
	const cases = [...transitionCases(path), flowReplayCase(path), ...failureCases(path)];
	const [module] = await runSuite(root, [{ unit: 'fixture.order-workflow', cases }], entry, {
		workers: 1,
		repeat: 1
	});
	const verdicts = Object.fromEntries(module.cases.map(({ id, status }) => [id, status]));
	expect(verdicts).toEqual({
		'allow-submit': 'pass',
		'timer-expire': 'pass',
		'refuse-resubmit': 'pass',
		'submit-pay-refund': 'pass',
		'charge-error': 'pass',
		'charge-timeout': 'pass',
		'charge-duplicate': 'pass'
	});
	const replay = module.cases.find(({ id }) => id === 'submit-pay-refund')!;
	expect(replay.callLog?.map((entry) => entry.operation)).toEqual([
		'Billing.reserve',
		'Billing.charge',
		'Billing.refund'
	]);
	expect(replay.clockLog?.some((entry) => entry.kind === 'advance')).toBe(true);
	const timeoutCase = module.cases.find(({ id }) => id === 'charge-timeout')!;
	expect(timeoutCase.callLog?.[0]?.outcome).toBe('timeout');
}, 30_000);

test.each(laneMutants)(
	'mutation proof: rejects module that $fault',
	async ({ name, targetCase, source }) => {
		const path = join(dir, `mutant-${name}.ts`);
		await writeFile(path, source);
		const cases = [...transitionCases(path), flowReplayCase(path), ...failureCases(path)];
		const [module] = await runSuite(root, [{ unit: 'fixture.order-workflow', cases }], entry, {
			workers: 1,
			repeat: 1
		});
		const target = module.cases.find(({ id }) => id === targetCase);
		expect(target?.status).toBe('fail');
	},
	30_000
);

test('CLI report includes SHA-256 judgeHash covering the case file bytes', async () => {
	const caseFile = join(dir, 'one-case.json');
	const content = JSON.stringify({
		schemaVersion: 1,
		modules: [
			{
				unit: 'function.case',
				cases: [
					{
						id: 'kebab',
						kind: 'call',
						target: { source: 'src/helpers/strings/case.ts', export: 'toKebabCase' },
						input: { args: [{ value: 'Hello world' }] },
						expect: { value: 'hello-world' }
					}
				]
			}
		]
	});
	await writeFile(caseFile, content);
	const run = spawnSync('bun', ['scripts/contract-tester.ts', '--experimental', caseFile], {
		cwd: root,
		encoding: 'utf8'
	});
	expect(run.status).toBe(0);
	const report = JSON.parse(run.stdout) as { judgeHash: string; counts: { pass: number } };
	expect(report.counts.pass).toBe(1);
	expect(report.judgeHash).toBe(computeCaseFileHash(content));
	expect(report.judgeHash).not.toBe(computeCaseFileHash(`${content}\n`));
}, 30_000);
