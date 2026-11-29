import { test } from 'vitest';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';
import { parityReport } from '../../src/core/execution-runtimes/scripted-deploy/parity';
import type { DeployProject } from '../../src/validators/execution-runtimes/DeployManifestValidator';

const stagingProfile = {
	bindings: { API: 'a' },
	secretNames: [],
	migrations: [],
	runtimes: {},
	flags: {}
};

function project(prodBinding: string, differences: Record<string, string> = {}) {
	const prodProfile = { ...stagingProfile, bindings: { API: prodBinding } };
	return {
		config: {
			targets: {
				staging: { profile: stagingProfile },
				prod: { profile: prodProfile }
			},
			differences
		} as unknown as DeployProject,
		prodProfile
	};
}

test('Reports no differences when prod matches staging', () => {
	const profile = stagingProfile;
	const config = {
		targets: { staging: { profile }, prod: { profile } },
		differences: {}
	} as unknown as DeployProject;
	const report = parityReport(config, {});
	expect(report.coverage).toEqual({ staging: 'declared', preprod: 'absent', prod: 'declared' });
	expect(report.differences).toEqual([]);
	expect(report.snapshots).toEqual({});
	expect(report.blocked).toBe(false);
	expect(report.digest).toMatch(/^[0-9a-f]{64}$/);
	recordExampleCases(
		{
			unitId: 'function.execution-runtimes-scripted-deploy-parity',
			symbol: 'parityReport',
			state: 'reports-no-differences-when-prod-matches-staging',
			evidence: 'examples-cases',
			file: 'reports-no-differences-when-prod-matches-staging.json'
		},
		[
			{
				name: 'matching declared staging and prod profiles',
				input: { config, observations: {} },
				output: report
			}
		]
	);
});

test('Blocks on an unexplained binding drift', () => {
	const { config } = project('b');
	const report = parityReport(config, {});
	expect(report.differences).toEqual([
		{ environment: 'prod', field: 'bindings.API', expected: 'a', observed: 'b', reason: null }
	]);
	expect(report.blocked).toBe(true);
	recordExampleCases(
		{
			unitId: 'function.execution-runtimes-scripted-deploy-parity',
			symbol: 'parityReport',
			state: 'blocks-on-an-unexplained-binding-drift',
			evidence: 'examples-cases',
			file: 'blocks-on-an-unexplained-binding-drift.json'
		},
		[
			{
				name: 'prod binding differs without a declared reason',
				input: { config, observations: {} },
				output: report
			}
		]
	);
});

test('Allows a declared difference and records observed snapshot', () => {
	const { config, prodProfile } = project('b', { 'bindings.API': 'prod has its own API' });
	const observation = {
		target: 'stage-1',
		version: 'v1',
		source: 'a'.repeat(40),
		artifact: null,
		observedAt: 1,
		profile: stagingProfile
	};
	const observations = { staging: observation };
	const report = parityReport(config, observations);
	expect(report.differences).toEqual([
		{
			environment: 'prod',
			field: 'bindings.API',
			expected: 'a',
			observed: 'b',
			reason: 'prod has its own API'
		}
	]);
	expect(report.blocked).toBe(false);
	expect(report.coverage.staging).toBe('observed');
	expect(report.snapshots).toEqual({
		staging: { target: 'stage-1', version: 'v1', source: 'a'.repeat(40), artifact: null }
	});
	recordExampleCases(
		{
			unitId: 'function.execution-runtimes-scripted-deploy-parity',
			symbol: 'parityReport',
			state: 'allows-a-declared-difference-and-records-observed-snapshot',
			evidence: 'examples-cases',
			file: 'allows-a-declared-difference-and-records-observed-snapshot.json'
		},
		[
			{
				name: 'documented prod drift with a staging read-back',
				input: { config, observations, prodProfile },
				output: report
			}
		]
	);
});
