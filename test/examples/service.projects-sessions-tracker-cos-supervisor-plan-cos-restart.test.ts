import { test } from 'vitest';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';
import {
	cosHealthyAfter,
	planCosRestart
} from '../../src/services/projects-sessions/tracker-cos-supervisor/planCosRestart';
import type { CosSupervisorState } from '../../src/services/projects-sessions/TrackerCosSupervisorService.types';

const NOW = 10_000_000;
const unitId = 'service.projects-sessions-tracker-cos-supervisor-plan-cos-restart';
const symbol = 'planCosRestart';

function plan(state: CosSupervisorState, resumable = true) {
	return planCosRestart(state, { now: NOW, resumable });
}

function record(state: string, cases: Parameters<typeof recordExampleCases>[1]) {
	recordExampleCases(
		{ unitId, symbol, state, evidence: 'examples-cases', file: `${state}.json` },
		cases
	);
}

test('wait holds a restart until retryAt', () => {
	const waiting = { state: { failures: 1, retryAt: NOW + 1 }, resumable: true };
	const due = { state: { failures: 1, retryAt: NOW }, resumable: true };
	const waitPlan = plan(waiting.state);
	const duePlan = plan(due.state);
	expect(waitPlan).toEqual({ action: 'wait' });
	expect(duePlan).toEqual({
		action: 'start',
		mode: 'resume',
		failures: 1,
		retryAt: NOW,
		alert: false
	});
	record('wait', [
		{ name: 'restart is held while retryAt is in the future', input: waiting, output: waitPlan },
		{ name: 'restart starts once retryAt is reached', input: due, output: duePlan }
	]);
});

test('first and long-lived deaths restart at once', () => {
	expect(cosHealthyAfter).toBe(600_000);
	const longLived = {
		state: { failures: 5, retryAt: 0, startedAt: NOW - 600_000, mode: 'resume' as const },
		resumable: true
	};
	const fresh = { state: { failures: 0, retryAt: 0 }, resumable: false };
	const longLivedPlan = plan(longLived.state, longLived.resumable);
	const freshPlan = plan(fresh.state, fresh.resumable);
	expect(longLivedPlan).toEqual({
		action: 'start',
		mode: 'resume',
		failures: 1,
		retryAt: NOW,
		alert: false
	});
	expect(freshPlan).toMatchObject({ action: 'start', mode: 'fresh', failures: 1 });
	record('first', [
		{
			name: 'a death after the healthy window restarts at once',
			input: longLived,
			output: longLivedPlan
		},
		{ name: 'first start without resume is fresh', input: fresh, output: freshPlan }
	]);
});

test('quick deaths back off exponentially with a cap', () => {
	const priorFailures = [1, 2, 3, 4, 10];
	const expectedFailures = [2, 3, 4, 5, 11];
	const expectedWaits = [120_000, 240_000, 480_000, 900_000, 900_000];
	const cases = priorFailures.map((failures, index) => {
		const input = { state: { failures, retryAt: 0, startedAt: NOW - 1000 }, resumable: true };
		const output = plan(input.state);
		expect(output).toMatchObject({ action: 'start', failures: expectedFailures[index] });
		expect(output).toMatchObject({ retryAt: NOW + expectedWaits[index] });
		return { name: `quick death after ${failures} failures`, input, output };
	});
	record('backoff', cases);
});

test('alert fires only on the fourth restart in a row', () => {
	const cases = [2, 3, 4].map((failures) => {
		const input = { state: { failures, retryAt: 0, startedAt: NOW - 1000 }, resumable: true };
		const output = plan(input.state);
		return { name: `quick death after ${failures} failures`, input, output };
	});
	const alerts = cases.map(({ output }) => output.action === 'start' && output.alert);
	expect(alerts).toEqual([false, true, false]);
	record('alert', cases);
});

test('a quick resume death falls back to fresh and fresh resumes', () => {
	const resumeDied = {
		state: { failures: 1, retryAt: 0, startedAt: NOW - 1000, mode: 'resume' as const },
		resumable: true
	};
	const freshDied = {
		state: { failures: 1, retryAt: 0, startedAt: NOW - 1000, mode: 'fresh' as const },
		resumable: true
	};
	const resumeDiedPlan = plan(resumeDied.state, resumeDied.resumable);
	const freshDiedPlan = plan(freshDied.state, freshDied.resumable);
	expect(resumeDiedPlan).toMatchObject({ action: 'start', mode: 'fresh' });
	expect(freshDiedPlan).toMatchObject({ action: 'start', mode: 'resume' });
	record('stop-resuming', [
		{
			name: 'quick death of a resumed conversation restarts fresh',
			input: resumeDied,
			output: resumeDiedPlan
		},
		{ name: 'quick death of a fresh start resumes', input: freshDied, output: freshDiedPlan }
	]);
});
