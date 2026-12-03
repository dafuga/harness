import { test } from 'vitest';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';
import {
	planCosRestart as planCosRestartUnit,
	cosHealthyAfter
} from '../../src/services/projects-sessions/tracker-cos-supervisor/planCosRestart';
import type { CosRestartPlan } from '../../src/services/projects-sessions/TrackerCosSupervisorService.types';

type StartPlan = Extract<CosRestartPlan, { action: 'start' }>;
const planCosRestart = (...args: Parameters<typeof planCosRestartUnit>): StartPlan =>
	planCosRestartUnit(...args) as StartPlan;

const NOW = 10_000_000;
const symbol = 'planCosRestart';
const unitId = 'service.projects-sessions-tracker-cos-supervisor-plan-cos-restart';

function record(state: string, cases: Parameters<typeof recordExampleCases>[1]) {
	recordExampleCases(
		{ unitId, symbol, state, evidence: 'examples-cases', file: `${state}.json` },
		cases
	);
}

test('wait', () => {
	const later = planCosRestart({ failures: 1, retryAt: NOW + 1 }, { now: NOW, resumable: true });
	const due = planCosRestart({ failures: 1, retryAt: NOW }, { now: NOW, resumable: true });
	expect(later).toEqual({ action: 'wait' });
	expect(due.action).toBe('start');
	record('wait', [
		{ name: 'retryAt in the future waits', input: { retryAt: NOW + 1 }, output: later },
		{ name: 'retryAt equal to now starts', input: { retryAt: NOW }, output: due }
	]);
});

test('first', () => {
	const longLived = planCosRestart(
		{ failures: 5, retryAt: 0, startedAt: NOW - cosHealthyAfter, mode: 'resume' },
		{ now: NOW, resumable: true }
	);
	const fresh = planCosRestart({ failures: 0, retryAt: 0 }, { now: NOW, resumable: false });
	expect(cosHealthyAfter).toBe(600000);
	expect(longLived).toEqual({
		action: 'start',
		mode: 'resume',
		failures: 1,
		retryAt: NOW,
		alert: false
	});
	expect(fresh.mode).toBe('fresh');
	expect(fresh.failures).toBe(1);
	record('first', [
		{
			name: 'long-lived resume restarts at once',
			input: { failures: 5, startedAt: NOW - cosHealthyAfter },
			output: longLived
		},
		{ name: 'first fresh start', input: { failures: 0, resumable: false }, output: fresh }
	]);
});

test('backoff', () => {
	const cases = [1, 2, 3, 4, 10].map((failures) => {
		const plan = planCosRestart(
			{ failures, retryAt: 0, startedAt: NOW - 1000 },
			{ now: NOW, resumable: true }
		);
		return { name: `quick death after ${failures} failures`, input: { failures }, output: plan };
	});
	expect(cases.map(({ output }) => output.failures)).toEqual([2, 3, 4, 5, 11]);
	expect(cases.map(({ output }) => output.retryAt - NOW)).toEqual([
		120000, 240000, 480000, 900000, 900000
	]);
	record('backoff', cases);
});

test('alert', () => {
	const plan = (failures: number) =>
		planCosRestart({ failures, retryAt: 0, startedAt: NOW - 1000 }, { now: NOW, resumable: true });
	expect(plan(3).alert).toBe(true);
	expect(plan(2).alert).toBe(false);
	expect(plan(4).alert).toBe(false);
	record(
		'alert',
		[2, 3, 4].map((failures) => ({
			name: `alert check after ${failures} failures`,
			input: { failures },
			output: plan(failures)
		}))
	);
});

test('stop-resuming', () => {
	const resumed = planCosRestart(
		{ failures: 1, retryAt: 0, startedAt: NOW - 1000, mode: 'resume' },
		{ now: NOW, resumable: true }
	);
	const reset = planCosRestart(
		{ failures: 1, retryAt: 0, startedAt: NOW - 1000, mode: 'fresh' },
		{ now: NOW, resumable: true }
	);
	expect(resumed.mode).toBe('fresh');
	expect(reset.mode).toBe('resume');
	record('stop-resuming', [
		{ name: 'quick resume death falls back to fresh', input: { mode: 'resume' }, output: resumed },
		{ name: 'quick fresh death tries resume', input: { mode: 'fresh' }, output: reset }
	]);
});
