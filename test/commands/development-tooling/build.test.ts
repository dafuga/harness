import { writeFileSync, readFileSync } from 'node:fs';
import { loadCliProgram } from '../../../src/cli/loadCliProgram';
import * as design from '../../../src/commands/planning-collaboration/design-command/factoryDesignViaFactory';
import * as plan from '../../../src/commands/development-tooling/factory-command/factoryPlanRunner';
import * as build from '../../../src/commands/development-tooling/factory-command/factoryBuildRunner';
import { existsSync } from 'node:fs';
import { afterEach, expect, test, vi } from 'vitest';
import { withTempDir } from '../../support/temporary';
import { measureWorkload } from '../../support/measureWorkload';
import { buildRequest } from '../../../src/commands/development-tooling/build-command/buildStages';
import {
	recordBuild,
	readBuildAction
} from '../../../src/commands/development-tooling/factory-command/uiBuildReceipt';
import type { FactoryRunReceipt } from '../../../src/commands/development-tooling/factory-command/factoryRun.types';
import {
	assertOfflineEnvironment,
	stagePlan
} from '../../../src/commands/development-tooling/build-command/buildStages';
import { mockStageAdapter } from '../../../src/commands/development-tooling/build-command/mockStageAdapter';
import type { BuildKind } from '../../../src/commands/development-tooling/build-command/buildStages.types';

afterEach(() => {
	vi.unstubAllEnvs();
	vi.unstubAllGlobals();
});

async function inWorkspace(run: () => Promise<void> | void) {
	await withTempDir('build-offline-', async (root) => {
		const before = process.cwd();
		process.chdir(root);
		try {
			await run();
		} finally {
			process.chdir(before);
		}
	});
}

const receipt: FactoryRunReceipt = {
	name: 'UIBuildFactory',
	flow: 'build-approved-ui-page',
	mode: 'mock',
	status: 'passed',
	steps: [],
	costUsd: 0,
	paidCalls: 0,
	modelCalls: 0,
	actions: [],
	receiptPath: 'receipt.json'
};

test.each(['component', 'page', 'feature'] as BuildKind[])(
	'Offline %s reads the factory receipt without repeating work',
	(kind) =>
		inWorkspace(async () => {
			const result = await measureWorkload(
				'command.development-tooling-build',
				'offline-' + kind,
				() => {
					const start = recordBuild(kind, true, receipt);
					expect(readBuildAction('status', kind, true)).toEqual(start);
					return readBuildAction('continue', kind, true);
				}
			);
			expect(result).toMatchObject({ name: 'UIBuildFactory', status: 'passed', paidCalls: 0 });
		})
);

test.each([
	'invalid-design',
	'review-rejected',
	'contract-timeout',
	'unproven-row',
	'undecided-row',
	'e2e-failure',
	'budget-stop',
	'missing-video-marker'
])('MOCK identifies %s', (scenario) => {
	const request = buildRequest('feature', 'Demo', { goal: 'Fixture', video: true }, 'sample');
	const observations = stagePlan('feature', true).map((stage) =>
		mockStageAdapter(scenario).run(stage, request)
	);
	expect(observations.filter((o) => o.result === 'fail')).toHaveLength(1);
});

test('MOCK fallback identifies the alternate implementation fixture', () => {
	const adapter = mockStageAdapter('build-escalation');
	expect(
		adapter.run('code', { item: 'a', kind: 'page', name: 'A', goal: 'A', stages: [], budgetUsd: 5 })
			.actor
	).toMatch(/fallback/);
});

test('MOCK refuses live destinations and production before writing', () =>
	inWorkspace(() => {
		for (const key of [
			'HARNESS_HUB_ORIGIN',
			'PROJECT_REPORTS_R2_ENDPOINT',
			'PROJECT_REPORTS_R2_BUCKET',
			'HARNESS_TRACKER_URL',
			'TRACKER_URL'
		]) {
			expect(() => assertOfflineEnvironment({ [key]: 'live' })).toThrow(/isolated/);
		}
		vi.stubEnv('NODE_ENV', 'production');
		expect(() => recordBuild('sample', true, receipt)).toThrow(/isolated/);
		expect(existsSync('.cache')).toBe(false);
	}));

test('validation and cancellation preserve existing receipts', () =>
	inWorkspace(() => {
		expect(() => recordBuild('../invalid', true, receipt)).toThrow(/item/);
		expect(() =>
			buildRequest('page', 'Demo', { goal: 'A', budgetUsd: 'Infinity' }, 'sample')
		).toThrow(/Budget/);
		expect(existsSync('.cache')).toBe(false);
		recordBuild('sample', true, { ...receipt, status: 'failed', stoppedAt: 'code-part' });
		expect(() => readBuildAction('continue', 'sample', true)).toThrow(/code-part/);
		expect(readBuildAction('cancel', 'sample', true)?.status).toBe('cancelled');
		expect(readBuildAction('continue', 'sample', true)?.status).toBe('cancelled');
	}));

test('TestFactory exercises both host factory lines with their real stage outputs', async () => {
	const { runTestFactoryGate } = await import('../../../scripts/check-test-factory');
	const report = await runTestFactoryGate({
		root: process.cwd(),
		factories: ['FactoryPlanFactory', 'FactoryBuildFactory'],
		modes: ['mock']
	});
	expect(report.results).toHaveLength(2);
	for (const entry of report.results)
		expect(entry).toMatchObject({ passed: true, paidCalls: 0, costUsd: 0 });
}, 30000);

async function route(args: string[]) {
	const log = vi.spyOn(console, 'log').mockImplementation(() => {});
	try {
		const program = await loadCliProgram(args);
		program.commands
			.find((c) => c.name() === args[0])!
			.exitOverride()
			.configureOutput({ writeErr: () => {} });
		await program.parseAsync([...args, '--mock', '--json'], { from: 'user' });
		return JSON.parse(log.mock.calls.at(-1)![0]);
	} finally {
		log.mockRestore();
	}
}

test.each(['design', 'plan', 'build'])('%s factory forwards the native receipt', async (verb) => {
	const result = { name: 'Demo', mode: 'mock', receiptPath: 'saved.json', status: 'passed' };
	const run = {
		design: () => vi.spyOn(design, 'runDesignViaFactory'),
		plan: () => vi.spyOn(plan, 'runFactoryPlan'),
		build: () => vi.spyOn(build, 'runFactoryBuild')
	}[verb]!();
	try {
		run.mockResolvedValue(result as never);
		expect(await route([verb, 'factory', 'Demo'])).toEqual(result);
		expect(run).toHaveBeenCalledExactlyOnceWith(
			'Demo',
			expect.objectContaining({ mock: true, root: process.cwd() })
		);
	} finally {
		run.mockRestore();
	}
});

test.each(['page', 'component'])('offline test checks the actual %s bundle', async (kind) =>
	inWorkspace(async () => {
		const path = 'src/Demo.svelte';
		const content = '<main data-part="demo">Demo</main>';
		const row = {
			path,
			target: path,
			part: 'demo',
			componentName: 'Demo',
			content,
			sharedDependencies: [],
			planSha256: 'a'.repeat(64)
		};
		const source = JSON.stringify({ files: [{ path, content }] });
		const inputs = {
			'ui-part-code': source,
			'prepared-targets': [row],
			'judge-rows': [{ ...row, status: 'pending-review' }]
		};
		writeFileSync('inputs.json', JSON.stringify(inputs));
		const args = ['build', 'test', kind, path, '--inputs', 'inputs.json'];
		const result = await route(args);
		expect(result).toMatchObject({
			kind,
			targetPath: path,
			name: 'TestFactory',
			mode: 'mock',
			status: 'passed',
			paidCalls: 0,
			costUsd: 0
		});
		expect(JSON.parse(readFileSync(result.receiptPath, 'utf8'))).toMatchObject({
			status: 'passed',
			flow: 'mock-test'
		});
		await expect(
			route(['build', 'test', kind, 'src/Other.svelte', '--inputs', 'inputs.json'])
		).rejects.toThrow(/target/i);
	})
);

test('offline factory test replays built judge rows and names each step without values', async () => {
	const before = process.exitCode;
	try {
		const result = await route(['build', 'test', 'factory', 'DesignFactory']);
		const names = result.parts.map((part: { stepId: string }) => part.stepId);
		expect(names.length).toBeGreaterThan(0);
		// Only commit-design has judge cases: every other step runs, but may not count as passed.
		expect(result).toMatchObject({
			name: 'DesignFactory',
			kind: 'factory',
			status: 'no-expected-values',
			passed: false,
			counts: { passed: 1, failed: 0, noExpectedValues: names.length - 1 }
		});
		expect(result.unvaluedSteps).toEqual(names.filter((id: string) => id !== 'commit-design'));
		expect(process.exitCode).toBe(1);
	} finally {
		process.exitCode = before;
	}
}, 30000);
