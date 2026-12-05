import { test } from 'vitest';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';
import { parityReport } from '../../src/core/execution-runtimes/scripted-deploy/parity';
import { hash } from '../../src/core/execution-runtimes/scripted-deploy/contracts';

const unitId = 'function.execution-runtimes-scripted-deploy-parity';
const symbol = 'parityReport';
const source = 'a'.repeat(40);

const base = {
	bindings: { DB: 'd1:fake' },
	secretNames: ['FAKE_NAME'],
	migrations: [],
	runtimes: { node: 'v24' },
	flags: {}
};

const release = [
	{ name: 'm1', digest: '1'.repeat(64) },
	{ name: 'm2', digest: '2'.repeat(64) },
	{ name: 'm3', digest: '3'.repeat(64) }
];

function declare(profiles: Record<string, unknown>, differences: Record<string, string> = {}) {
	const targets = Object.fromEntries(
		Object.entries(profiles).map(([env, profile]) => [env, { profile }])
	);
	return { targets, differences } as never;
}

function obs(profile: unknown = base) {
	return {
		target: 't',
		version: 'v1',
		source,
		artifact: null,
		observedAt: 1,
		profile
	} as never;
}

function fullConfig(differences: Record<string, string> = {}) {
	return declare({ staging: base, preprod: base, prod: base }, differences);
}

test('clean profiles are not blocked and carry a digest', () => {
	const config = fullConfig();
	const report = parityReport(config, { staging: obs() });
	expect(report.differences).toEqual([]);
	expect(report.blocked).toBe(false);
	expect(report.coverage).toEqual({ staging: 'observed', preprod: 'declared', prod: 'declared' });
	expect(report.snapshots).toEqual({
		staging: { target: 't', version: 'v1', source, artifact: null }
	});
	const { digest, ...rest } = report;
	expect(digest).toBe(hash(rest as never));
	recordExampleCases(
		{ unitId, symbol, state: 'clean', evidence: 'examples-cases', file: 'clean.json' },
		[
			{
				name: 'matching profiles report no differences',
				input: { observations: { staging: 'matching base profile' } },
				output: report
			}
		]
	);
});

test('an undeclared environment is absent and skipped', () => {
	const config = declare({ staging: base, preprod: base });
	const report = parityReport(config, {});
	expect(report.coverage.prod).toBe('absent');
	expect(report.coverage.staging).toBe('declared');
	expect(report.differences).toEqual([]);
	expect(report.snapshots).toEqual({});
	recordExampleCases(
		{
			unitId,
			symbol,
			state: 'absent-target',
			evidence: 'examples-cases',
			file: 'absent-target.json'
		},
		[
			{
				name: 'prod without declaration is absent',
				input: { declaredTargets: ['staging', 'preprod'] },
				output: report
			}
		]
	);
});

test('a declared difference without a reason blocks', () => {
	const prodProfile = { ...base, flags: { beta: 'on' } };
	const config = declare({ staging: base, preprod: base, prod: prodProfile });
	const report = parityReport(config, { staging: obs() });
	expect(report.differences).toEqual([
		{ environment: 'prod', field: 'flags.beta', expected: null, observed: 'on', reason: null }
	]);
	expect(report.blocked).toBe(true);
	recordExampleCases(
		{
			unitId,
			symbol,
			state: 'unexplained-declared-diff',
			evidence: 'examples-cases',
			file: 'unexplained-declared-diff.json'
		},
		[
			{
				name: 'prod flag without a reviewed reason blocks',
				input: { prodFlags: { beta: 'on' }, differences: {} },
				output: report
			}
		]
	);
});

test('a reviewed reason for a field does not block', () => {
	const prodProfile = { ...base, flags: { beta: 'on' } };
	const config = declare(
		{ staging: base, preprod: base, prod: prodProfile },
		{ 'flags.beta': 'prod only' }
	);
	const report = parityReport(config, { staging: obs() });
	expect(report.differences).toEqual([
		{
			environment: 'prod',
			field: 'flags.beta',
			expected: null,
			observed: 'on',
			reason: 'prod only'
		}
	]);
	expect(report.blocked).toBe(false);
	recordExampleCases(
		{
			unitId,
			symbol,
			state: 'allowed-diff',
			evidence: 'examples-cases',
			file: 'allowed-diff.json'
		},
		[
			{
				name: 'prod flag with reviewed reason passes',
				input: { prodFlags: { beta: 'on' }, differences: { 'flags.beta': 'prod only' } },
				output: report
			}
		]
	);
});

test('live drift from the declared profile ignores allowed reasons', () => {
	const config = fullConfig({ 'bindings.DB': 'ok' });
	const drifted = obs({ ...base, bindings: { DB: 'd1:other' }, secretNames: [] });
	const report = parityReport(config, { staging: drifted });
	expect(report.differences).toEqual([
		{
			environment: 'staging',
			field: 'bindings.DB',
			expected: 'd1:fake',
			observed: 'd1:other',
			reason: null
		},
		{
			environment: 'staging',
			field: 'secretNames.FAKE_NAME',
			expected: true,
			observed: null,
			reason: null
		}
	]);
	expect(report.blocked).toBe(true);
	recordExampleCases(
		{
			unitId,
			symbol,
			state: 'observed-drift',
			evidence: 'examples-cases',
			file: 'observed-drift.json'
		},
		[
			{
				name: 'live binding and secret drift blocks despite config reason',
				input: { differences: { 'bindings.DB': 'ok' }, observed: { staging: 'drifted' } },
				output: report
			}
		]
	);
});

test('candidate migrations not applied on the target are reported', () => {
	const applied = [release[0], { name: 'm2', digest: 'f'.repeat(64) }];
	const migrated = { ...base, migrations: applied };
	const config = declare({ staging: migrated, preprod: migrated, prod: migrated });
	const candidate = { release: { migrations: release } as never, target: 'prod' as const };
	const report = parityReport(config, { prod: obs(migrated) }, candidate);
	expect(report.differences).toEqual([
		{
			environment: 'prod',
			field: 'migrations.m2',
			expected: '2'.repeat(64),
			observed: 'f'.repeat(64),
			reason: null
		},
		{
			environment: 'prod',
			field: 'migrations.m3',
			expected: '3'.repeat(64),
			observed: null,
			reason: null
		}
	]);
	expect(report.blocked).toBe(true);
	const unobserved = parityReport(config, {}, candidate);
	expect(unobserved.differences.map(({ field, observed }) => [field, observed])).toEqual([
		['migrations.m1', null],
		['migrations.m2', null],
		['migrations.m3', null]
	]);
	recordExampleCases(
		{
			unitId,
			symbol,
			state: 'migration-drift',
			evidence: 'examples-cases',
			file: 'migration-drift.json'
		},
		[
			{
				name: 'prod migrations with mismatched and missing digests block',
				input: { candidate: release, prodApplied: applied },
				output: report
			},
			{
				name: 'no prod observation reports every candidate migration',
				input: { candidate: release, prodApplied: null },
				output: unobserved
			}
		]
	);
});
