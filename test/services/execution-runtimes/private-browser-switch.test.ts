import { afterEach, expect, test, vi } from 'vitest';
import { PrivateBrowserGateService } from '../../../src/services/execution-runtimes/PrivateBrowserGateService';
import { PrivateBrowserSwitchService } from '../../../src/services/execution-runtimes/PrivateBrowserSwitchService';
import type { PrivateBrowserSwitchRecord } from '../../../src/services/execution-runtimes/PrivateBrowserSwitchService.types';
import { releasedHold } from '../../support/releasedHold';
import { approve, profileRelay } from '../../support/profileRelay';

const phone = 'paired-device';
const read = async () => 'reviewed result';

async function fixture(reopens = 1, hold = releasedHold()) {
	const steps: string[] = [];
	const records: PrivateBrowserSwitchRecord[] = [];
	const verifyResult = vi.fn(async () => true);
	const gate = new PrivateBrowserGateService(
		{
			revokeInput: async () => void steps.push('input stopped'),
			disposeForm: async () => undefined,
			verifyResult
		},
		hold
	);
	await gate.recover();
	steps.length = 0;
	const reopen = vi.fn(async () => {
		steps.push('reopened');
		return 'full' as const;
	});
	const service = new PrivateBrowserSwitchService({
		gate,
		approval: { takeReopen: () => reopens-- > 0 },
		reopen,
		record: (entry) => records.push(entry)
	});
	const control = async () => (await gate.request(phone))?.requestId ?? '';
	return { service, gate, reopen, verifyResult, steps, records, control };
}

afterEach(() => vi.useRealTimers());

test('the person in control can switch once, without losing control, and it is recorded', async () => {
	const { service, gate, records, steps, control } = await fixture();
	const id = await control();
	expect(await service.person(id, phone)).toBe('switched');
	expect(steps).toEqual(['input stopped', 'reopened']);
	expect(gate.permitsInput(id, phone)).toBe(true);
	expect(await gate.read(read), 'the agent stays out').toBeUndefined();
	expect(await service.person(id, phone)).toBe('approval-needed');
	expect(gate.permitsInput(id, phone), 'asking again changes nothing').toBe(true);
	expect(records).toEqual([
		{
			at: expect.any(String),
			startedBy: 'person',
			reason: 'person-asked',
			outcome: 'switched',
			browser: 'full'
		},
		expect.objectContaining({ outcome: 'approval-needed', browser: undefined })
	]);
});

test('anyone without control is refused, and that does not use up the approval', async () => {
	const { service, reopen, records, control } = await fixture();
	expect(await service.person('no-window', phone)).toBe('refused');
	const id = await control();
	expect(await service.person(id, 'another-person')).toBe('refused');
	expect(await service.person('copied-other-id', phone)).toBe('refused');
	expect(reopen).not.toHaveBeenCalled();
	expect(records.map((entry) => entry.outcome)).toEqual(['refused', 'refused', 'refused']);
	expect(await service.person(id, phone)).toBe('switched');
});

test('input stops during a switch and the switch adds no time', async () => {
	vi.useFakeTimers();
	const { service, gate, reopen, control } = await fixture();
	const id = await control();
	const opened = Promise.withResolvers<'full'>();
	reopen.mockReturnValueOnce(opened.promise);
	await vi.advanceTimersByTimeAsync(4 * 60_000);
	const switching = service.person(id, phone);
	await vi.advanceTimersByTimeAsync(30_000);
	expect(gate.permitsInput(id, phone)).toBe(false);
	opened.resolve('full');
	expect(await switching).toBe('switched');
	expect(gate.lease(id, phone)?.endsInMs).toBe(30_000);
	await vi.advanceTimersByTimeAsync(30_000);
	expect(gate.permitsInput(id, phone)).toBe(false);
});

test('time running out during a switch waits for it and then checks the page', async () => {
	vi.useFakeTimers();
	const { service, gate, reopen, verifyResult, control } = await fixture();
	const id = await control();
	const opened = Promise.withResolvers<'full'>();
	reopen.mockReturnValueOnce(opened.promise);
	const switching = service.person(id, phone);
	await vi.advanceTimersByTimeAsync(5 * 60_000);
	expect(gate.status()).toBe('disposing');
	expect(verifyResult).not.toHaveBeenCalled();
	opened.resolve('full');
	expect(await switching).toBe('switched');
	await vi.advanceTimersByTimeAsync(0);
	expect(verifyResult).toHaveBeenCalledOnce();
	expect(gate.permitsInput(id, phone)).toBe(false);
});

test('Harness stops the agent first and gives it back only a checked page', async () => {
	const { service, gate, verifyResult, records } = await fixture();
	const output = Promise.withResolvers<string>();
	let stopped = false;
	const reading = gate.read(async (signal) => {
		signal.addEventListener('abort', () => (stopped = true));
		return output.promise;
	});
	await Promise.resolve();
	const switching = service.harness('sign-in');
	await Promise.resolve();
	expect(stopped).toBe(true);
	expect(records, 'it waits for the agent to be out').toEqual([]);
	output.resolve('late output');
	expect(await reading).toBeUndefined();
	expect(await switching).toBe('switched');
	expect(verifyResult).toHaveBeenCalledOnce();
	expect(await gate.read(read)).toBe('reviewed result');
	expect(records).toEqual([expect.objectContaining({ startedBy: 'harness', reason: 'sign-in' })]);
});

test('Harness does not switch while a person has control, and never ends a hold', async () => {
	const { service, gate, verifyResult, control } = await fixture();
	const id = await control();
	expect(await service.harness('page-failed')).toBe('refused');
	expect(gate.permitsInput(id, phone)).toBe(true);
	await gate.drop(id, phone);
	expect(await service.harness('page-failed')).toBe('switched');
	expect(verifyResult).not.toHaveBeenCalled();
	expect(gate.status()).toBe('verification-required');
});

test('the hold is stored before Harness reopens a page, and without it nothing is reopened', async () => {
	const hold = releasedHold();
	const { service, reopen } = await fixture(1, hold);
	reopen.mockImplementationOnce(async () => {
		expect(hold.held).toBe(true);
		return 'full' as const;
	});
	expect(await service.harness('sign-in')).toBe('switched');
	const broken = { held: false, keep: () => false, release: () => undefined };
	const run = await fixture(1, broken);
	expect(await run.service.harness('sign-in')).toBe('failed');
	expect(run.reopen).not.toHaveBeenCalled();
});

test('a failed switch keeps the agent out and needs a new approval', async () => {
	for (const startedBy of ['harness', 'person'] as const) {
		const { service, gate, reopen, records, control } = await fixture();
		reopen.mockRejectedValueOnce(new Error('synthetic failure'));
		const start = async () =>
			startedBy === 'person'
				? service.person(await control(), phone)
				: service.harness('page-failed');
		expect(await start()).toBe('failed');
		expect(gate.status()).toBe('verification-required');
		expect(await gate.read(read)).toBeUndefined();
		expect(await start()).toBe('approval-needed');
		expect(records.map((entry) => entry.outcome)).toEqual(['failed', 'approval-needed']);
	}
});

test.each([
	[1, [true, false]],
	[0, [false, false]]
])(
	'an approval with reopening set to %s covers at most one switch, in its own session only',
	async (reopen, taken) => {
		const run = await profileRelay('harness-browser-fixture', {}, reopen);
		const { service } = run;
		try {
			await service.open();
			expect(service.takeReopen(), 'nothing is approved yet').toBe(false);
			expect(await approve(run)).toBe('completed');
			expect([service.takeReopen(), service.takeReopen()]).toEqual(taken);
			await service.close();
			expect(service.takeReopen(), 'the session is closed').toBe(false);
			await service.open();
			expect(service.takeReopen(), 'a new container needs a new approval').toBe(false);
		} finally {
			await service.close();
		}
	},
	20_000
);
