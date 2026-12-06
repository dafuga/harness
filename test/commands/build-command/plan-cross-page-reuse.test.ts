import { describe, expect, test } from 'vitest';
import { markPlan } from '../../../src/commands/development-tooling/build-command/componentRegistryPlan';
import {
	runVaultDialogPlan,
	vaultAddLoginRunData,
	vaultImportRunData
} from '../../support/build-plan-vault-dialogs-fixture';
import { withTempRepo } from '../../support/temporary';

interface PlanOutput {
	name: string;
	main: { name: string }[];
	shared: {
		name: string;
		description: string;
		usedBy: string[];
		decision: string;
		designMatch: string | null;
		plannedBy?: string;
	}[];
	data: {
		name: string;
		description: string;
		usedBy: string[];
		repoPath?: string;
		status: string;
		plannedBy?: string;
	}[];
}

function expectImportReusesAddLogin(plan: PlanOutput) {
	expect(plan.shared.find((p) => p.name === 'Detail card')).toBeUndefined();
	expect(plan.shared.find((p) => p.name === 'Login card')).toMatchObject({
		name: 'Login card',
		decision: 'reuse-planned',
		designMatch: 'LoginCard',
		plannedBy: 'VaultAddLoginDialog'
	});
	expect(plan.shared.find((p) => p.name === 'Card frame')?.usedBy).toContain('Login card');
	expect(plan.shared.find((p) => p.name === 'Label value pair')?.usedBy).toContain('Login card');
	expect(plan.data.find((d) => d.name === 'Request expiry timer controller')).toBeUndefined();
	expect(plan.data.find((d) => d.name === 'Request expiry countdown helper')).toMatchObject({
		name: 'Request expiry countdown helper',
		status: 'reuse-planned',
		repoPath: 'PLANNED:VaultAddLoginDialog',
		plannedBy: 'VaultAddLoginDialog'
	});
	expect(plan.data.find((d) => d.name === 'Device biometric confirmation')).toBeUndefined();
	expect(plan.data.find((d) => d.name === 'Biometric confirmation gate')).toMatchObject({
		name: 'Biometric confirmation gate',
		status: 'reuse-planned',
		repoPath: 'PLANNED:VaultAddLoginDialog',
		plannedBy: 'VaultAddLoginDialog'
	});
	for (const name of [
		'Password import request store / API',
		'Requested services helper',
		'Import decision actions',
		'Dialog open/close controller'
	]) {
		expect(plan.data.find((d) => d.name === name)).toMatchObject({
			name,
			status: 'new',
			repoPath: 'NEW'
		});
	}
	const marks = markPlan(plan, [], { page: 'VaultImportDialog', package: 'packages/hub' });
	expect(marks.find((m) => m.part === 'Login card')).toMatchObject({
		part: 'Login card',
		mark: 'reuse-planned',
		component: 'LoginCard',
		owner: 'VaultAddLoginDialog'
	});
}

function expectAddLoginReusesImport(plan: PlanOutput) {
	expect(plan.shared.find((p) => p.name === 'Login card')).toBeUndefined();
	expect(plan.shared.find((p) => p.name === 'Detail card')).toMatchObject({
		name: 'Detail card',
		decision: 'reuse-planned',
		designMatch: 'DetailCard',
		plannedBy: 'VaultImportDialog'
	});
	expect(plan.data.find((d) => d.name === 'Request expiry countdown helper')).toBeUndefined();
	expect(plan.data.find((d) => d.name === 'Request expiry timer controller')).toMatchObject({
		name: 'Request expiry timer controller',
		status: 'reuse-planned',
		repoPath: 'PLANNED:VaultImportDialog',
		plannedBy: 'VaultImportDialog'
	});
	expect(plan.data.find((d) => d.name === 'Biometric confirmation gate')).toBeUndefined();
	expect(plan.data.find((d) => d.name === 'Device biometric confirmation')).toMatchObject({
		name: 'Device biometric confirmation',
		status: 'reuse-planned',
		repoPath: 'PLANNED:VaultImportDialog',
		plannedBy: 'VaultImportDialog'
	});
	for (const name of [
		'Vault add-login request store / API',
		'Add-login decision actions',
		'Add-login dialog controller'
	]) {
		expect(plan.data.find((d) => d.name === name)).toMatchObject({
			name,
			status: 'new',
			repoPath: 'NEW'
		});
	}
}

describe('cross-page reuse-planned matching in harness plan', () => {
	test('VaultImportDialog (run-LlPj6J) reuses Login card, expiry helper, and biometric gate planned by VaultAddLoginDialog (run-ISWh5R)', async () => {
		await withTempRepo(async ({ root, git }) => {
			const res = await runVaultDialogPlan(root, git, vaultImportRunData, [vaultAddLoginRunData]);
			expect(res.exitCode, res.stderr).toBe(0);
			expectImportReusesAddLogin(JSON.parse(res.stdout) as PlanOutput);
		});
	}, 45_000);

	test('VaultAddLoginDialog (run-ISWh5R) reuses Detail card, expiry timer, and biometric confirmation planned by VaultImportDialog (run-LlPj6J)', async () => {
		await withTempRepo(async ({ root, git }) => {
			const res = await runVaultDialogPlan(root, git, vaultAddLoginRunData, [vaultImportRunData]);
			expect(res.exitCode, res.stderr).toBe(0);
			expectAddLoginReusesImport(JSON.parse(res.stdout) as PlanOutput);
		});
	}, 45_000);
});
