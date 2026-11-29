import { expect, test } from 'vitest';
import {
	allowedInheritedFailure,
	compareCheckFailures
} from '../scripts/shared-checks/checkFailureComparison';
import type { CheckReplayEvidence } from '../scripts/shared-checks/checkFailureComparison';
import { checkFailureSignatures } from '../scripts/shared-checks/checkFailureSignatures';

const hubCases = [
	'tests/e2e/hub-home-live-overview.spec.ts:26:2 › tablet: recorded Tracker jobs appear as cards on the board',
	'tests/e2e/hub-home-live-overview.spec.ts:26:2 › phone-light: recorded Tracker jobs appear as cards on the board',
	'tests/e2e/hub-home-needs-you.spec.ts:193:2 › a choice tapped during a live change answers that ask (tablet)'
];

const hubLog = [
	'Running 19 tests',
	...hubCases.flatMap((id, index) => [
		`  ${index + 1}) ${id}`,
		index === 2
			? '    Error: expect(received).toBeLessThan(expected)'
			: '    Error: expect(locator).toBeFocused() failed',
		index === 2 ? '    Expected: < 100' : '    Expected: focused',
		index === 2 ? '    Received: 200' : '    Received: inactive',
		...(index === 1 ? ['    Error: element(s) not found'] : [])
	]),
	'  3 failed',
	'  16 passed'
].join('\n');

const registryLog = [
	'Error: script.run-checks: contract input primaryShardBootstrap.commit has unknown type',
	'script.run-checks: contract input primaryShardBootstrap.tree has unknown type',
	'Registry is stale; run harness units index --write (1: update script.run-checks)'
].join('\n');

const swiftLog =
	'ios/Checks/Native/HubAccountChecks.swift: file has 235 lines\n164 Swift files checked; 1 findings.\n';

function failed(checkId: string, log: string): CheckReplayEvidence {
	return {
		commit: 'candidate',
		status: 'failed',
		failures: checkFailureSignatures(checkId, log, '/worktrees/candidate')
	};
}

test('retains every historical Hub assertion when the equivalent pinned main run passes', () => {
	const check = 'check:hub';
	const candidate = failed(check, hubLog);
	const main = { commit: 'pinned-main', status: 'passed', failures: [] } as const;
	const result = compareCheckFailures(
		check,
		candidate,
		{ candidate, main: { ...main, failures: [] } },
		true
	);
	expect(result.classification).toBe('candidate-only');
	expect(result.candidate.failures.map(({ id }) => id)).toEqual(
		hubCases.map((id) => id.replace(/:\d+:\d+/, '')).sort()
	);
	expect(result.main).toMatchObject({ commit: 'pinned-main', status: 'passed' });
	expect(
		allowedInheritedFailure(result, {
			candidate: candidate.commit,
			main: main.commit,
			repairs: ['tzd4cw', 'z7ks0w']
		})
	).toBe(false);
	const changed = {
		...failed(check, hubLog.replace('Received: 200', 'Received: 140')),
		commit: main.commit
	};
	expect(
		compareCheckFailures(check, candidate, { candidate, main: changed }, true).classification
	).toBe('ambiguous');
});

test.each([
	['units:check', registryLog, 'z7ks0w', 3],
	['check:desktop', swiftLog, 'tzd4cw', 1]
])(
	'routes identical historical %s failures to the existing repair',
	(check, log, repair, count) => {
		const candidate = failed(check, log);
		const main = { ...failed(check, log), commit: 'pinned-main' };
		const result = compareCheckFailures(check, candidate, { candidate, main }, true);
		expect(result).toMatchObject({ classification: 'inherited', baselineRepair: repair });
		expect(result.candidate.failures).toHaveLength(count);
		expect(result.main?.failures).toEqual(candidate.failures);
		expect(allowedInheritedFailure(result)).toBe(false);
		const allowance = { candidate: candidate.commit, main: main.commit, repairs: [repair] };
		expect(allowedInheritedFailure(result, allowance)).toBe(true);
		expect(allowedInheritedFailure(result, { ...allowance, main: 'new-main' })).toBe(false);
		expect(allowedInheritedFailure(result, { ...allowance, candidate: 'rebased-candidate' })).toBe(
			false
		);
		expect(allowedInheritedFailure(result, { ...allowance, repairs: ['another-repair'] })).toBe(
			false
		);
		expect(compareCheckFailures(check, candidate, { candidate, main }, false).classification).toBe(
			'ambiguous'
		);
	}
);

test('classifies incomplete or missing evidence without treating it as a matched failure', () => {
	const bunLog = [
		'bun test v1.2.18',
		'test/affected.test.ts:',
		'error: expect(received).toBe(expected)',
		'Expected: 1',
		'Received: 5',
		'(fail) board case [0.80ms]',
		' 0 pass',
		' 1 fail'
	].join('\n');
	const bunCase = checkFailureSignatures('test/affected.test.ts', bunLog, '/candidate');
	expect(bunCase).toMatchObject([
		{ id: 'test/affected.test.ts › board case', signature: expect.any(String) }
	]);
	expect(
		checkFailureSignatures('test/affected.test.ts', bunLog.replace('0.80ms', '2.27ms'), '/main')
	).toEqual(bunCase);
	const vitest = [
		' FAIL  test/queue.test.ts > queue case',
		'AssertionError: expected 5 to be 1',
		'- 1',
		'+ 5',
		' ❯ test/queue.test.ts:5:16',
		'      Tests  1 failed (1)'
	].join('\n');
	expect(checkFailureSignatures('test:unit', vitest, '/candidate')).toMatchObject([
		{ id: 'test/queue.test.ts › queue case', signature: expect.any(String) }
	]);

	expect(
		checkFailureSignatures('check:hub', hubLog + '\n[output truncated]', '/candidate')
	).toEqual([]);
	expect(
		checkFailureSignatures('check:hub', hubLog.replace('3 failed', '4 failed'), '/candidate')
	).toEqual([]);
	expect(checkFailureSignatures('check:hub', 'Error: command not found', '/candidate')).toEqual([]);
	const candidate = { commit: 'candidate', status: 'infrastructure', failures: [] } as const;
	expect(
		compareCheckFailures('check:hub', { ...candidate, failures: [] }, {}, true).classification
	).toBe('infrastructure');
});
