import { afterEach, expect, it, vi } from 'vitest';
import { runFactory } from '../src/commands/development-tooling/factory-command/factoryRunRunner';
import { factoryRepos } from './support/factories/factoryDesignRepo';

const repos = factoryRepos();
afterEach(() => repos.cleanup());

it.each([
	'designManifest',
	'approved page or module design manifest',
	'approvedPageOrModuleDesignManifest',
	'approvedManifest'
])(
	'refuses unsigned UI designs passed through %s before capture',
	async (key) => {
		const calls: string[] = [];
		const result = await runFactory('UIPlanFactory', {
			root: process.cwd(),
			outDir: repos.make('approval-'),
			flow: 'plan-ui',
			budgetUsd: 0.25,
			inputs: { 'target name': 'NeedsYou', 'budget USD': 0.25, [key]: 'manifest.json' },
			testActions: new Set([
				'tracker.read-review:read-review',
				'filesystem.read-design-manifest:read-design-manifest',
				'playwright.launch:launch'
			]),
			outsideAdapter: async (f) => {
				calls.push(f);
				if (f === 'tracker.read-review') return { content: 'Latest plan review item: none' };
				if (f === 'filesystem.read-design-manifest') return { content: '{}' };
				throw Error('unexpected capture');
			},
			modelCaller: vi.fn().mockRejectedValue(Error('unexpected model call'))
		});
		// The run got past a passing reference check, so the refusal below is the design approval.
		expect(result.steps.find((step) => step.stepId === 'check-factory-references')?.status).toBe(
			'passed'
		);
		expect(result.stoppedAt).toBe('load-and-capture');
		const failed = result.steps.find((step) => step.status === 'failed');
		expect(failed?.errorCode).toBe('DESIGN_NOT_APPROVED');
		expect(calls).toContain('filesystem.read-design-manifest');
		expect(calls).not.toContain('playwright.launch');
		expect(result.paidCalls).toBe(0);
		// The real reference check takes about 4 s on a busy NUC.
	},
	30_000
);
