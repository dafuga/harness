import { writeFileSync, readFileSync } from 'node:fs';
import { loadCliProgram } from '../../../src/cli/loadCliProgram';
import * as design from '../../../src/commands/planning-collaboration/design-command/factoryDesignViaFactory';
import * as plan from '../../../src/commands/development-tooling/factory-command/factoryPlanRunner';
import * as build from '../../../src/commands/development-tooling/factory-command/factoryBuildRunner';
import { existsSync } from 'node:fs';
import { createHash } from 'node:crypto';
import * as runner from '../../../src/commands/development-tooling/factory-command/factoryRunRunner';
import { runUiCommand } from '../../../src/commands/development-tooling/factory-command/uiCommandFactory';
import { afterEach, expect, test, vi } from 'vitest';
import { withTempDir, withTempRepo } from '../../support/temporary';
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

test('offline factory test replays built judge rows', async () => {
	const result = await route(['build', 'test', 'factory', 'DesignFactory']);
	expect(result).toMatchObject({ name: 'DesignFactory', kind: 'factory', passed: true });
	expect(result.parts.length).toBeGreaterThan(0);
}, 30000);

test('component target preparation uses the command identity and committed plan pins', async () => {
	vi.stubEnv('HARNESS_BUILD_MOCK', '0');
	await withTempRepo(async ({ root, git }) => {
		const name = 'ListRow';
		const item = 'UI-1042';
		const parts = [name];
		const path = 'src/ListRow.svelte';
		const approvedPlan = {
			schemaVersion: 1,
			name,
			item,
			parts,
			sections: [],
			shared: [{ name, path, content: 'Display a list row' }]
		};
		const planPath = 'plan.json';
		const bytes = JSON.stringify(approvedPlan);
		writeFileSync(root + '/' + planPath, bytes);
		git('add', planPath);
		git('commit', '-qm', 'plan');
		const planCommit = git('rev-parse', 'HEAD');
		const planSha256 = createHash('sha256').update(bytes).digest('hex');
		const inputs = root + '/pins.json';
		writeFileSync(inputs, JSON.stringify({ planPath, planCommit, planSha256, approvedPlan }));
		const cwd = vi.spyOn(process, 'cwd').mockReturnValue(root);
		const run = vi.spyOn(runner, 'runFactory').mockImplementationOnce(async (_, options) => {
			const from = options.inputs?.from;
			const plan = { item, name, parts, branch: 'build/' + item, from, target: 'component' };
			const action = { targets: ['component'], plan };
			const prepare = options.outsideAdapter!;
			const result = await prepare('target', 'prepare', action);
			expect(result.prepared).toEqual([expect.objectContaining({ path, planSha256 })]);
			for (const mismatch of [{ from: 'HEAD' }, { item: 'other' }, { name: 'Other' }]) {
				const changed = { ...action, plan: { ...plan, ...mismatch } };
				await expect(prepare('target', 'prepare', changed)).rejects.toMatchObject({
					code: 'INVALID_BUILD_REQUEST'
				});
			}
			throw Error('Stopped after verified targets');
		});
		try {
			await expect(
				runUiCommand('component', name, { item, parts, inputs, publish: false })
			).rejects.toThrow('Stopped after verified targets');
		} finally {
			run.mockRestore();
			cwd.mockRestore();
		}
	});
});
