import { test, vi } from 'vitest';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';
import { VaultTeardownService } from '../../src/services/accounts-access/VaultTeardownService';
import type { VaultCleanupStep } from '../../src/services/accounts-access/VaultTeardownService.types';
import type { VaultSecurityEvent } from '../../src/utils/accounts-access/vaultSecurityAudit.types';
import type { VaultTeardownStep } from '../../src/utils/accounts-access/vaultTeardown.types';

const c = (name: string, input: unknown, output: unknown) => ({ name, input, output });
const record = (state: string, cases: Parameters<typeof recordExampleCases>[1]) =>
	recordExampleCases(
		{
			unitId: 'service.accounts-access-vault-teardown',
			symbol: 'VaultTeardownService.run',
			state,
			evidence: 'examples-cases',
			file: `${state}.json`
		},
		cases
	);

function makeFixture(initialNow = 1000) {
	let now = initialNow;
	const cleanup = vi.fn<(step: VaultCleanupStep) => Promise<void>>(async () => {});
	const readSecurityLog = vi.fn<() => Promise<VaultSecurityEvent[] | null>>(async () => []);
	const service = new VaultTeardownService({ cleanup, readSecurityLog, now: () => now });
	const setNow = (value: number) => {
		now = value;
	};
	return { service, cleanup, readSecurityLog, setNow };
}

test('cleanup steps run in the given order and an all-success run reports nothing failed', async () => {
	const { service, cleanup, readSecurityLog } = makeFixture();
	const steps: VaultTeardownStep[] = [
		{ step: 'close-cdp-endpoint', by: 5000 },
		{ step: 'provider-logout', path: '/logout', by: 5000 },
		{ step: 'remove-container', by: 5000 },
		{ step: 'verify-removal', by: 5000 }
	];
	const outcome = await service.run(steps, []);
	expect(cleanup).toHaveBeenCalledTimes(4);
	expect(cleanup.mock.calls.map((call) => call[0].step)).toEqual([
		'close-cdp-endpoint',
		'provider-logout',
		'remove-container',
		'verify-removal'
	]);
	expect(outcome).toEqual({ failed: [], audit: [], followUps: [] });
	expect(readSecurityLog).not.toHaveBeenCalled();
	record('runs-cleanup-steps-in-order-with-clean-outcome', [
		c('all cleanup steps succeed in order', { steps, leaseSessions: [] }, outcome)
	]);
});

test('a rejected cleanup is recorded by step name only and the remaining steps still run', async () => {
	const { service, cleanup } = makeFixture();
	cleanup.mockImplementation(async (step) => {
		if (step.step === 'provider-logout') throw new Error('private detail');
	});
	const steps: VaultTeardownStep[] = [
		{ step: 'provider-logout', path: '/logout', by: 5000 },
		{ step: 'remove-container', by: 5000 }
	];
	const outcome = await service.run(steps, []);
	expect(outcome.failed).toEqual(['provider-logout']);
	expect(cleanup).toHaveBeenCalledWith({ step: 'remove-container', by: 5000 });
	expect(JSON.stringify(outcome)).not.toContain('private detail');
	record('failed-cleanup-is-recorded-and-later-steps-still-run', [
		c('rejected cleanup redacts error and continues', { steps }, outcome)
	]);
});

test('a cleanup that succeeds after its by deadline is recorded as failed; at the deadline exactly it passes', async () => {
	const step: VaultTeardownStep = { step: 'remove-container', by: 5000 };
	const late = makeFixture(1000);
	late.cleanup.mockImplementation(async () => late.setNow(6000));
	const lateOutcome = await late.service.run([step], []);
	expect(lateOutcome.failed).toEqual(['remove-container']);

	const onTime = makeFixture(1000);
	onTime.cleanup.mockImplementation(async () => onTime.setNow(5000));
	const onTimeOutcome = await onTime.service.run([step], []);
	expect(onTimeOutcome.failed).toEqual([]);
	record('cleanup-finishing-after-deadline-counts-as-failed', [
		c('finishing after deadline fails', { step, finishedAt: 6000 }, lateOutcome),
		c('finishing at deadline passes', { step, finishedAt: 5000 }, onTimeOutcome)
	]);
});

test('a security-log step whose time has come reads the log and appends a verdict', async () => {
	const { service, readSecurityLog } = makeFixture(2000);
	readSecurityLog.mockResolvedValue([
		{ kind: 'token-created', at: 1500 },
		{ kind: 'login', at: 1600, session: 'lease-1' },
		{ kind: 'other', at: 900 }
	]);
	const step: VaultTeardownStep = {
		step: 'security-log',
		source: 'fixture-log',
		at: 2000,
		from: 1000
	};
	const outcome = await service.run([step], ['lease-1']);
	expect(readSecurityLog).toHaveBeenCalledTimes(1);
	expect(readSecurityLog).toHaveBeenCalledWith(step);
	expect(outcome.audit).toEqual([
		{ verdict: 'alert', findings: [{ kind: 'token-created', at: 1500 }] }
	]);
	expect(outcome.followUps).toEqual([]);
	record('due-security-log-step-is-audited', [
		c('due security log alerts on unexpected token', { step, leaseSessions: ['lease-1'] }, outcome)
	]);
});

test('a log with only harmless events in the window is clean with the count checked', async () => {
	const { service, readSecurityLog } = makeFixture(3000);
	readSecurityLog.mockResolvedValue([
		{ kind: 'other', at: 1000 },
		{ kind: 'other', at: 3000 },
		{ kind: 'other', at: 3001 }
	]);
	const step: VaultTeardownStep = { step: 'security-log', source: 's', at: 2000, from: 1000 };
	const outcome = await service.run([step], []);
	expect(outcome.audit).toEqual([{ verdict: 'clean', checked: 2 }]);
	record('clean-log-reports-count-in-window', [
		c('harmless events in inclusive window are clean', { step, now: 3000 }, outcome)
	]);
});

test('a security-log step scheduled in the future is carried forward unread', async () => {
	const { service, readSecurityLog, setNow } = makeFixture(1000);
	const step: VaultTeardownStep = { step: 'security-log', source: 's', at: 2000, from: 500 };
	const earlyOutcome = await service.run([step], []);
	expect(earlyOutcome.followUps).toEqual([step]);
	expect(earlyOutcome.audit).toEqual([]);
	expect(readSecurityLog).not.toHaveBeenCalled();

	setNow(2000);
	const dueOutcome = await service.run([step], []);
	expect(dueOutcome.followUps).toEqual([]);
	expect(dueOutcome.audit).toHaveLength(1);
	record('future-security-log-step-becomes-follow-up', [
		c('future step deferred unread', { step, now: 1000 }, earlyOutcome),
		c('step at exact due time is audited', { step, now: 2000 }, dueOutcome)
	]);
});

test('a rejected or null log read yields an unverifiable verdict', async () => {
	const { service, readSecurityLog } = makeFixture(2000);
	const step: VaultTeardownStep = { step: 'security-log', source: 's', at: 1000, from: 0 };
	const expected = [
		{ verdict: 'unverifiable', reason: 'The provider security log could not be read.' }
	];
	readSecurityLog.mockRejectedValueOnce(new Error('provider down'));
	const rejectedOutcome = await service.run([step], []);
	expect(rejectedOutcome.audit).toEqual(expected);

	readSecurityLog.mockResolvedValueOnce(null);
	const nullOutcome = await service.run([step], []);
	expect(nullOutcome.audit).toEqual(expected);
	record('unreadable-security-log-is-unverifiable', [
		c('rejected log read is unverifiable', { step, mode: 'reject' }, rejectedOutcome),
		c('null log read is unverifiable', { step, mode: 'null' }, nullOutcome)
	]);
});

test('a flag-unverifiable step becomes an unverifiable verdict with its reason without calling any port', async () => {
	const { service, cleanup, readSecurityLog } = makeFixture();
	const step: VaultTeardownStep = { step: 'flag-unverifiable', reason: 'no log recipe', at: 1000 };
	const outcome = await service.run([step], []);
	expect(outcome).toEqual({
		failed: [],
		audit: [{ verdict: 'unverifiable', reason: 'no log recipe' }],
		followUps: []
	});
	expect(cleanup).not.toHaveBeenCalled();
	expect(readSecurityLog).not.toHaveBeenCalled();
	record('flag-unverifiable-step-passes-reason-through', [
		c('flag-unverifiable passes reason through', { step }, outcome)
	]);
});

test('without a now function the service uses Date.now', async () => {
	vi.useFakeTimers();
	vi.setSystemTime(10_000);
	try {
		const service = new VaultTeardownService({
			cleanup: vi.fn(async () => {}),
			readSecurityLog: vi.fn(async () => [])
		});
		const expired = await service.run([{ step: 'remove-container', by: 9_999 }], []);
		const exact = await service.run([{ step: 'remove-container', by: 10_000 }], []);
		expect(expired.failed).toEqual(['remove-container']);
		expect(exact.failed).toEqual([]);
		record('default-clock-is-date-now', [
			c('past deadline fails under Date.now', { by: 9_999, systemTime: 10_000 }, expired),
			c('exact deadline passes under Date.now', { by: 10_000, systemTime: 10_000 }, exact)
		]);
	} finally {
		vi.useRealTimers();
	}
});
