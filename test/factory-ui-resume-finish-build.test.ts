import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { resolveFactoryStepsDir } from '../src/commands/development-tooling/factory-command/factoryRunRunner';
import { executeFinishBuild } from '../output/built-factories/UIBuildFactory/steps/finish-build/finish-build';

describe('Resume finish-build regression (Vault 025618 & ChiefOfStaffWidget 030004)', () => {
	it('resolves CLI-owned UIBuildFactory steps from the CLI repo root instead of a stale pin worktree', () => {
		const cliSteps = resolve(process.cwd(), 'output/built-factories/UIBuildFactory/steps');
		expect(resolveFactoryStepsDir('/private/tmp/hub-build-pins/work', 'UIBuildFactory')).toBe(cliSteps);
		expect(resolveFactoryStepsDir('/private/tmp/hub-build-pins/work', 'UIBuildFactory', 'custom/steps')).toBe(
			resolve('/private/tmp/hub-build-pins/work', 'custom/steps')
		);
	});

	it.each([
		{
			label: 'Vault 025618/resume-032550',
			dir: 'output/ember/opus/builds/025618/Vault/resume-032550',
			expectedBranch: 'build/d1e8f9',
			expectedTarget: 'page',
			expectedParts: ['VaultRequestCard', 'HubVaultPage']
		},
		{
			label: 'ChiefOfStaffWidget 030004/resume-032703',
			dir: 'output/ember/opus/builds/030004/ChiefOfStaffWidget/resume-032703',
			expectedBranch: 'build/9thfcp',
			expectedTarget: 'component',
			expectedParts: ['ChiefOfStaffWidget']
		}
	])('passes executeFinishBuild on real resumed state $label without loosening target/parts checks', async (tc) => {
		const statePath = resolve(process.cwd(), tc.dir, 'resume-state.json');
		if (!existsSync(statePath)) return;
		const state = JSON.parse(readFileSync(statePath, 'utf8')) as { bag: Record<string, unknown> };
		const bag = state.bag;
		const pushed: Array<{ action: string; branch: unknown; remote: unknown }> = [];
		const out = await executeFinishBuild(
			{
				'initial-receipt': bag['initial-receipt'],
				'landed-parts': bag['landed-parts'],
				'test-factory-result': bag['test-factory-result'],
				reusedComponents: bag['reusedComponents'],
				'dependency-waves': bag['dependency-waves'],
				'module-test-result': bag['module-test-result'],
				'part-review-result': bag['part-review-result']
			},
			{
				git: async (action, req) => {
					pushed.push({ action, branch: req.branch, remote: req.remote });
					return { ok: true, branch: req.branch };
				}
			}
		);
		expect(pushed).toHaveLength(1);
		expect(pushed[0].action).toBe('push-branch');
		expect(pushed[0].branch).toBe(tc.expectedBranch);
		const receipt = out.receipt as Record<string, unknown>;
		expect(receipt.status).toBe('completed');
		expect(receipt.testFactoryPassed).toBe(true);
		expect(receipt.target).toBe(tc.expectedTarget);
		expect(receipt.parts).toEqual(tc.expectedParts);
		expect(receipt.pushed).toBe(true);
	});
});
