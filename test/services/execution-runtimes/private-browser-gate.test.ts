import { afterEach, expect, test, vi } from 'vitest';
import { measureWorkload } from '../../support/measureWorkload';
import { releasedHold } from '../../support/releasedHold';
import { PrivateBrowserGateService } from '../../../src/services/execution-runtimes/PrivateBrowserGateService';

const fixture = () => {
	const revokeInput = vi.fn(async () => undefined);
	const disposeForm = vi.fn<() => Promise<void>>(async () => undefined);
	const verifyResult = vi.fn(async () => true);
	const gate = new PrivateBrowserGateService(
		{ revokeInput, disposeForm, verifyResult },
		releasedHold()
	);
	return { gate, revokeInput, disposeForm, verifyResult };
};

const admitted = async (gate: PrivateBrowserGateService) => {
	const receipt = await gate.request('paired-device');
	expect(receipt).toEqual({ requestId: expect.any(String) });
	if (!receipt) throw new Error('Private entry was not admitted');
	return receipt.requestId;
};

afterEach(() => vi.useRealTimers());

test('recover denies reads on boot and requires input revocation and confirmed form disposal', async () => {
	const { gate, revokeInput, disposeForm, verifyResult } = fixture();
	const read = vi.fn(async () => 'reviewed result');
	expect(gate.status()).toBe('blocked');
	expect(await gate.read(read)).toBeUndefined();
	expect(await gate.request('paired-device')).toBeUndefined();
	expect(read).not.toHaveBeenCalled();

	revokeInput.mockRejectedValueOnce(new Error('protected fixture'));
	expect(await gate.recover()).toBe(false);
	expect(disposeForm).not.toHaveBeenCalled();
	disposeForm.mockRejectedValueOnce(new Error('protected fixture'));
	expect(await gate.recover()).toBe(false);
	expect(await gate.read(read)).toBeUndefined();

	expect(await gate.recover()).toBe(true);
	expect(disposeForm).toHaveBeenCalledTimes(2);
	expect(verifyResult).not.toHaveBeenCalled();
	expect(await gate.read(read)).toBe('reviewed result');
	read.mockRejectedValueOnce(new Error('protected fixture'));
	expect(await gate.read(read)).toBeUndefined();
});

test('request aborts and drains existing work before private input and drops its output', async () => {
	await measureWorkload(
		'service.execution-runtimes-private-browser-gate',
		'drain-read-and-cancel-private-window',
		async () => {
			const { gate } = fixture();
			await gate.recover();
			const started = Promise.withResolvers<AbortSignal>();
			const output = Promise.withResolvers<string>();
			const existing = gate.read(async (signal) => {
				started.resolve(signal);
				return output.promise;
			});
			const signal = await started.promise;
			const concurrent = vi.fn(async () => 'concurrent browser content');
			expect(
				await gate.read(concurrent),
				'one reviewed display operation at a time'
			).toBeUndefined();
			expect(concurrent).not.toHaveBeenCalled();
			const starting = gate.request('paired-device');
			expect(signal.aborted).toBe(true);
			expect(gate.status()).toBe('draining');
			expect(await gate.request('paired-device')).toBeUndefined();
			const later = vi.fn(async () => 'other browser content');
			expect(await gate.read(later)).toBeUndefined();
			expect(later).not.toHaveBeenCalled();
			output.resolve('synthetic private canary');
			expect(await existing).toBeUndefined();

			const receipt = await starting;
			expect(receipt).toEqual({ requestId: expect.any(String) });
			expect(gate.status()).toBe('private');
			expect(await gate.cancel(receipt?.requestId ?? '')).toBe(true);
		}
	);
});

test('finish requires the active request and paired device and waits for cleanup and verification', async () => {
	const { gate, revokeInput, disposeForm, verifyResult } = fixture();
	await gate.recover();
	const requestId = await admitted(gate);
	expect(gate.permitsInput(requestId, 'different-device')).toBe(false);
	expect(gate.permitsInput('copied-other-id', 'paired-device')).toBe(false);
	expect(gate.permitsInput(requestId, 'paired-device')).toBe(true);
	expect(await gate.finish(requestId, 'different-device')).toBe(false);
	expect(await gate.finish('copied-other-id', 'paired-device')).toBe(false);

	const closed = Promise.withResolvers<void>();
	disposeForm.mockReturnValueOnce(closed.promise);
	const ending = gate.finish(requestId, 'paired-device');
	expect(gate.status()).toBe('disposing');
	expect(gate.permitsInput(requestId, 'paired-device')).toBe(false);
	expect(await gate.finish(requestId, 'paired-device')).toBe(false);
	expect(await gate.read(async () => 'unsafe')).toBeUndefined();
	expect(verifyResult).not.toHaveBeenCalled();
	expect(revokeInput).toHaveBeenCalledTimes(2);
	closed.resolve();
	expect(await ending).toBe(true);
	expect(gate.status()).toBe('ready');
	expect(await gate.finish(requestId, 'paired-device')).toBe(false);
	expect(await gate.read(async () => 'approved result')).toBe('approved result');
});

test('expiry denies private input, disposes the form and rejects a stale completion', async () => {
	vi.useFakeTimers();
	const { gate, disposeForm, verifyResult } = fixture();
	await gate.recover();
	const requestId = await admitted(gate);
	const closed = Promise.withResolvers<void>();
	disposeForm.mockReturnValueOnce(closed.promise);

	await vi.advanceTimersByTimeAsync(5 * 60_000);
	expect(gate.status()).toBe('disposing');
	expect(gate.permitsInput(requestId, 'paired-device')).toBe(false);
	expect(await gate.finish(requestId, 'paired-device')).toBe(false);
	expect(await gate.read(async () => 'unsafe')).toBeUndefined();
	closed.resolve();
	await vi.advanceTimersByTimeAsync(0);
	expect(verifyResult, 'the page is checked before the agent returns').toHaveBeenCalledOnce();
	expect(gate.status()).toBe('ready');
	expect(gate.receipt()).toEqual({ requestId, outcome: 'aborted' });
	expect(await gate.finish(requestId, 'paired-device')).toBe(false);
});

test('cancel disposes the form and keeps the gate closed on cleanup failure', async () => {
	const { gate, disposeForm } = fixture();
	await gate.recover();
	const requestId = await admitted(gate);
	disposeForm.mockRejectedValueOnce(new Error('protected fixture'));
	expect(await gate.cancel(requestId)).toBe(false);
	expect(gate.status()).toBe('blocked');
	expect(gate.permitsInput(requestId, 'paired-device')).toBe(false);
	expect(await gate.read(async () => 'unsafe')).toBeUndefined();
	expect(await gate.recover()).toBe(true);
	expect(gate.status(), 'a person had control, so the agent stays held').toBe(
		'verification-required'
	);
});

test('finish keeps ordinary reads blocked when the result page cannot be verified', async () => {
	const { gate, verifyResult } = fixture();
	await gate.recover();
	const requestId = await admitted(gate);
	verifyResult.mockResolvedValueOnce(false);
	expect(await gate.finish(requestId, 'paired-device')).toBe(false);
	expect(await gate.read(async () => 'unsafe')).toBeUndefined();
	expect(gate.status(), 'verified disposal lets the paired device retry').toBe(
		'verification-required'
	);
	const cancelled = await admitted(gate);
	expect(await gate.cancel(cancelled)).toBe(true);
	expect(await gate.read(async () => 'unsafe')).toBeUndefined();
	const retry = await admitted(gate);
	expect(await gate.finish(requestId, 'paired-device')).toBe(false);
	expect(await gate.finish(retry, 'paired-device')).toBe(true);
	expect(await gate.read(async () => 'safe')).toBe('safe');
});

test('time running out holds the agent when the page cannot be checked', async () => {
	vi.useFakeTimers();
	const { gate, verifyResult } = fixture();
	await gate.recover();
	const requestId = await admitted(gate);
	verifyResult.mockResolvedValueOnce(false);
	await vi.advanceTimersByTimeAsync(5 * 60_000);
	expect(gate.status()).toBe('verification-required');
	expect(gate.receipt()).toEqual({ requestId, outcome: 'aborted' });
	expect(await gate.read(async () => 'unsafe')).toBeUndefined();
});

test('a dropped connection never gives the page back to the agent', async () => {
	const { gate, disposeForm, verifyResult } = fixture();
	await gate.recover();
	const requestId = await admitted(gate);
	expect(await gate.drop(requestId, 'different-device')).toBe(false);
	expect(gate.permitsInput(requestId, 'paired-device')).toBe(true);
	expect(await gate.drop(requestId, 'paired-device')).toBe(true);
	expect(disposeForm).toHaveBeenCalledTimes(2);
	expect(verifyResult).not.toHaveBeenCalled();
	expect(gate.status()).toBe('verification-required');
	expect(await gate.read(async () => 'unsafe')).toBeUndefined();
	const retry = await admitted(gate);
	expect(await gate.finish(retry, 'paired-device')).toBe(true);
	expect(await gate.read(async () => 'safe')).toBe('safe');
});

test('a cancel before a person gets control leaves the agent as it was', async () => {
	const { gate, verifyResult } = fixture();
	await gate.recover();
	const failed = gate.request('paired-device', async () => Promise.reject(new Error('fixture')));
	expect(await failed).toBeUndefined();
	expect(verifyResult).not.toHaveBeenCalled();
	expect(gate.status()).toBe('ready');
});

test('control can be extended once, in the last minute, by the device that has it', async () => {
	vi.useFakeTimers();
	const { gate } = fixture();
	await gate.recover();
	const requestId = await admitted(gate);
	expect(gate.lease(requestId, 'paired-device')).toEqual({
		endsInMs: 5 * 60_000,
		extendable: false
	});
	expect(gate.extend(requestId, 'paired-device')).toBe(false);
	await vi.advanceTimersByTimeAsync(4 * 60_000);
	expect(gate.extend(requestId, 'different-device')).toBe(false);
	expect(gate.extend(requestId, 'paired-device')).toBe(true);
	await vi.advanceTimersByTimeAsync(5 * 60_000 + 30_000);
	expect(gate.permitsInput(requestId, 'paired-device')).toBe(true);
	expect(gate.extend(requestId, 'paired-device')).toBe(false);
	await vi.advanceTimersByTimeAsync(30_000);
	expect(gate.permitsInput(requestId, 'paired-device')).toBe(false);
	expect(gate.lease(requestId, 'paired-device')).toBeUndefined();
});
