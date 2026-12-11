import { test } from 'vitest';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';
import { scoreResourceHost } from '../../src/services/execution-runtimes/resource-placement/scoreResourceHost';
import type { ResourceHostClassification } from '../../src/core/execution-runtimes/resourcePlacementTypes';
import { host, work, policy } from '../support/resourcePlacementFixture';

const UNIT = 'function.execution-runtimes-score-resource-host';
const SYMBOL = 'scoreResourceHost';

function ok(): ResourceHostClassification {
	return { status: 'ok', reasons: [], ageMs: 0 };
}

function record(state: string, cases: Parameters<typeof recordExampleCases>[1]) {
	recordExampleCases(
		{ unitId: UNIT, symbol: SYMBOL, state, evidence: 'examples-cases', file: `${state}.json` },
		cases
	);
}

test('an idle runner scores 130 for Claude work', () => {
	const output = scoreResourceHost(host('m', 'runner'), work(), ok(), policy);
	expect(output).toStrictEqual({
		node: 'm',
		role: 'runner',
		fits: true,
		score: 130,
		status: 'ok',
		reasons: [
			'dedicated runner for Claude tmux sessions and Playwright',
			'12 GB RAM free, load 0/10 cores, 0 agent session(s)',
			'preferred for claude'
		]
	});
	record('runner-preferred', [{ name: 'idle runner for claude', input: 'runner,claude', output }]);
});

test('offline or unsampled hosts never fit', () => {
	const primary = scoreResourceHost(
		host('m', 'primary'),
		work(),
		{ status: 'offline', reasons: ['stale sample'], ageMs: 1 },
		policy
	);
	const unsampled = scoreResourceHost(
		host('m', 'other', { snapshot: null }),
		work(),
		{ status: 'ok', reasons: [], ageMs: null },
		policy
	);
	expect(primary).toStrictEqual({
		node: 'm',
		role: 'primary',
		fits: false,
		score: -Infinity,
		status: 'offline',
		reasons: ['runs Chief of Staff and many Codex sessions', 'offline (stale sample)']
	});
	expect(unsampled.status).toBe('offline');
	expect(unsampled.reasons).toStrictEqual(['offline (no sample)']);
	expect(unsampled.fits).toBe(false);
	record('offline', [
		{ name: 'stale primary host', input: 'primary,offline', output: primary },
		{ name: 'host without sample', input: 'other,no snapshot', output: unsampled }
	]);
});

test('role bonuses depend on the work kind', () => {
	const healthy = ok();
	const codex = scoreResourceHost(host('m', 'primary'), work({ kind: 'codex' }), healthy, policy);
	const primaryBuild = scoreResourceHost(
		host('m', 'primary'),
		work({ kind: 'build' }),
		healthy,
		policy
	);
	const runnerBuild = scoreResourceHost(
		host('m', 'runner'),
		work({ kind: 'build' }),
		healthy,
		policy
	);
	const otherClaude = scoreResourceHost(host('m', 'other'), work(), healthy, policy);
	expect(codex.score).toBe(125);
	expect(codex.reasons.at(-1)).toBe('preferred for codex');
	expect(primaryBuild.score).toBe(80);
	expect(primaryBuild.reasons.at(-1)).toBe('avoid heavy build next to Chief of Staff');
	expect(runnerBuild.score).toBe(110);
	expect(runnerBuild.reasons).toStrictEqual([
		'dedicated runner for Claude tmux sessions and Playwright',
		'12 GB RAM free, load 0/10 cores, 0 agent session(s)'
	]);
	expect(otherClaude.score).toBe(100);
	expect(otherClaude.reasons).toStrictEqual([
		'12 GB RAM free, load 0/10 cores, 0 agent session(s)'
	]);
	record('role-preferences', [
		{ name: 'primary codex', input: 'primary,codex', output: codex },
		{ name: 'primary build', input: 'primary,build', output: primaryBuild },
		{ name: 'runner build', input: 'runner,build', output: runnerBuild },
		{ name: 'other claude', input: 'other,claude', output: otherClaude }
	]);
});

test('sessions and heavy groups lower the score and appear in the load line', () => {
	const output = scoreResourceHost(
		host('m', 'other', { agentSessions: 2, heavyGroups: 1 }),
		work(),
		ok(),
		policy
	);
	expect(output.score).toBe(89);
	expect(output.reasons).toStrictEqual([
		'12 GB RAM free, load 0/10 cores, 2 agent session(s), 1 test runner/browser group(s)'
	]);
	record('sessions-penalty', [
		{ name: 'two sessions and one heavy group', input: 'other,2 sessions,1 heavy', output }
	]);
});

test('an overloaded host does not fit', () => {
	const output = scoreResourceHost(
		host('m', 'other'),
		work(),
		{ status: 'overloaded', reasons: ['cpu', 'memory'], ageMs: 0 },
		policy
	);
	expect(output.fits).toBe(false);
	expect(output.status).toBe('overloaded');
	expect(output.score).toBe(100);
	expect(output.reasons).toContain('overloaded: cpu; memory');
	record('overloaded', [{ name: 'overloaded other host', input: 'other,overloaded', output }]);
});

test('work that would eat the free reserve does not fit', () => {
	const output = scoreResourceHost(
		host('m', 'other'),
		work({ request: { cpus: 1, memoryMiB: 11264 } }),
		ok(),
		policy
	);
	expect(output.fits).toBe(false);
	expect(output.score).toBe(50);
	expect(output.reasons).toContain('would leave 1 GB free (needs 11 GB, keeps 2 GB)');
	record('memory-short', [{ name: '11 GB job on other host', input: 'other,11264 MiB', output }]);
});

test('a busy shared box does not fit and is penalised', () => {
	const busy: ResourceHostClassification = { status: 'busy', reasons: [], ageMs: 0 };
	const shared = scoreResourceHost(host('s', 'shared'), work(), busy, policy);
	const other = scoreResourceHost(host('m', 'other'), work(), busy, policy);
	expect(shared.fits).toBe(false);
	expect(shared.score).toBe(48);
	expect(shared.reasons).toStrictEqual([
		'shared by all bots; keeps headroom (at least 4 GB free after the job)',
		'12 GB RAM free, load 0/10 cores, 0 agent session(s)',
		'shared box is already busy'
	]);
	expect(other.fits).toBe(true);
	expect(other.score).toBe(85);
	record('shared-busy', [
		{ name: 'busy shared host', input: 'shared,busy', output: shared },
		{ name: 'busy other host', input: 'other,busy', output: other }
	]);
});
