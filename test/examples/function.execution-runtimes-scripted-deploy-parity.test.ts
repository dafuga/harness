import { test } from 'vitest';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';
import { parityReport } from '../../src/core/execution-runtimes/scripted-deploy/parity';
import { hash } from '../../src/core/execution-runtimes/scripted-deploy/contracts';

const base = {
	bindings: { DB: 'd1:fake' },
	secretNames: ['FAKE_NAME'],
	migrations: [],
	runtimes: { node: 'v24' },
	flags: {}
};
const SOURCE = 'a'.repeat(40);

function obs(profile: unknown = base) {
	return { target: 't', version: 'v1', source: SOURCE, artifact: null, observedAt: 1, profile };
}

function project(
	targets: Record<string, { profile: unknown }>,
	differences: Record<string, string> = {}
): never {
	return { targets, differences } as never;
}

function allTargets(profile: unknown = base) {
	return {
		staging: { profile },
		preprod: { profile },
		prod: { profile }
	};
}

function record(state: string, cases: Parameters<typeof recordExampleCases>[1]) {
	recordExampleCases(
		{
			unitId: 'function.execution-runtimes-scripted-deploy-parity',
			symbol: 'parityReport',
			state,
			evidence: 'examples-cases',
			file: state + '.json'
		},
		cases
	);
}

test('matching profiles are not blocked and carry a digest', () => {
	const config = project(allTargets());
	const report = parityReport(config, { staging: obs() as never });
	expect(report.differences).toEqual([]);
	expect(report.blocked).toBe(false);
	expect(report.coverage).toEqual({ staging: 'observed', preprod: 'declared', prod: 'declared' });
	expect(report.snapshots).toEqual({
		staging: { target: 't', version: 'v1', source: SOURCE, artifact: null }
	});
	const { digest, ...rest } = report;
	expect(digest).toBe(hash(rest as never));
	record('clean', [
		{ name: 'matching profiles report no differences', input: 'staging observed', output: report }
	]);
});

test('an undeclared environment is absent and skipped', () => {
	const { staging, preprod } = allTargets();
	const config = project({ staging, preprod });
	const report = parityReport(config, {});
	expect(report.coverage.prod).toBe('absent');
	expect(report.coverage.staging).toBe('declared');
	expect(report.differences).toEqual([]);
	expect(report.snapshots).toEqual({});
	record('absent-target', [
		{
			name: 'prod without a declared target is absent',
			input: 'staging and preprod only',
			output: report
		}
	]);
});

test('a declared difference without a reason blocks', () => {
	const config = project({
		...allTargets(),
		prod: { profile: { ...base, flags: { beta: 'on' } } }
	});
	const report = parityReport(config, {});
	const expected = [
		{ environment: 'prod', field: 'flags.beta', expected: null, observed: 'on', reason: null }
	];
	expect(report.differences).toEqual(expected);
	expect(report.blocked).toBe(true);
	record('unexplained-declared-diff', [
		{ name: 'undeclared prod flag blocks', input: 'prod flags.beta=on', output: report }
	]);
});

test('a reviewed reason for a field does not block', () => {
	const config = project(
		{ ...allTargets(), prod: { profile: { ...base, flags: { beta: 'on' } } } },
		{ 'flags.beta': 'prod only' }
	);
	const report = parityReport(config, {});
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
	record('allowed-diff', [
		{
			name: 'reviewed prod-only flag is allowed',
			input: 'flags.beta reason prod only',
			output: report
		}
	]);
});

test('live drift from the declared profile ignores allowed reasons', () => {
	const config = project(allTargets(), { 'bindings.DB': 'ok' });
	const drifted = obs({ ...base, bindings: { DB: 'd1:other' }, secretNames: [] });
	const report = parityReport(config, { staging: drifted as never });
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
	record('observed-drift', [
		{
			name: 'live drift is reported without reasons',
			input: 'staging bindings and secrets drift',
			output: report
		}
	]);
});

test('candidate migrations not applied on the target are reported', () => {
	const M = [
		{ name: 'm1', digest: '1'.repeat(64) },
		{ name: 'm2', digest: '2'.repeat(64) },
		{ name: 'm3', digest: '3'.repeat(64) }
	];
	const profile = { ...base, migrations: [M[0], { name: 'm2', digest: 'f'.repeat(64) }] };
	const config = project(allTargets(profile));
	const release = { release: { migrations: M } as never, target: 'prod' as const };
	const report = parityReport(config, { prod: obs(profile) as never }, release);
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
	const unobserved = parityReport(config, {}, release);
	expect(unobserved.differences.map(({ field, observed }) => [field, observed])).toEqual([
		['migrations.m1', null],
		['migrations.m2', null],
		['migrations.m3', null]
	]);
	record('migration-drift', [
		{
			name: 'unapplied candidate migrations block',
			input: 'prod observed m2 mismatch, m3 missing',
			output: report
		},
		{
			name: 'no prod observation reports every migration',
			input: 'no observations',
			output: unobserved
		}
	]);
});
