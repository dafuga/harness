import { randomUUID } from 'node:crypto';
import { afterEach, expect, test, vi } from 'vitest';
import type { RemoteBrowserFrame } from '../../../packages/remote/src/models/networking-security/RemoteBrowser.types';
import { read, streamFixture } from '../../support/privateBrowserStream';

const tap = { type: 'tap', x: 0.5, y: 0.5 };
const page = 'a'.repeat(16);
const denied = { code: 'method-denied' };

afterEach(() => vi.useRealTimers());

test('a person watches, takes control, works and hands back a checked page', async () => {
	const { page: done, state, gate, viewer } = await streamFixture();
	const phone = viewer();
	state.sequence = 7;
	state.need = true;
	expect(await phone.call('browserFrame', { after: 3 })).toEqual({
		status: { state: 'watching', address: 'shop.example/pay', need: true },
		frame: { page, sequence: 7, width: 1280, height: 800, data: 'picture-7' }
	});
	const { lease, ...status } = await phone.take();
	expect(status).toEqual({ state: 'controlling', address: 'shop.example/pay', reloadable: true });
	expect(lease).toMatchObject({
		extendable: false,
		field: { secret: true, top: 0.2, bottom: 0.3 }
	});
	expect(await gate.read(read), 'the agent is out').toBeUndefined();
	const events = [tap, { type: 'text', text: 'synthetic' }];
	await phone.call('browserInput', { lease: lease.id, page, sequence: 1, events });
	const after = await phone.call('browserControl', { action: 'handBack', lease: lease.id });
	expect(after.state).toBe('watching');
	expect(done, 'the agent page size is back before the check').toEqual([
		'390x700',
		'tap',
		'text',
		'1280x800',
		'checked'
	]);
	expect(await gate.read(read)).toBe('reviewed result');
});

test('while one person has control everyone else sees only that it is in use', async () => {
	const { state, session, viewer } = await streamFixture();
	const [phone, other, sameDevice] = [viewer(), viewer('phone-two'), viewer()];
	state.sequence = 1;
	const { lease } = await phone.take();
	for (const rival of [other, sameDevice]) {
		const busy = { state: 'busy', address: '' };
		expect(await rival.call('browserFrame', { after: 0 })).toEqual({ status: busy, frame: null });
		const input = { lease: lease.id, page, sequence: 1, events: [tap] };
		await expect(rival.call('browserInput', input)).rejects.toMatchObject(denied);
		await expect(rival.take()).rejects.toMatchObject(denied);
		for (const action of ['handBack', 'extend'])
			await expect(rival.call('browserControl', { action, lease: lease.id })).rejects.toMatchObject(
				denied
			);
		await expect(rival.call('browserReload')).rejects.toMatchObject(denied);
		await expect(rival.call('browserEnd')).rejects.toMatchObject(denied);
	}
	expect(session.end).not.toHaveBeenCalled();
	expect((await phone.call('browserFrame', { after: 0 })).frame.data).toBe('picture-1');
});

test('a picture asked for before someone took control is not delivered after it', async () => {
	const { view, viewer } = await streamFixture();
	const [phone, other] = [viewer(), viewer('phone-two')];
	const late = Promise.withResolvers<RemoteBrowserFrame>();
	view.frame.mockReturnValueOnce(late.promise);
	const waiting = other.call('browserFrame', { after: 0 });
	await vi.waitFor(() => expect(view.frame).toHaveBeenCalled());
	const { lease } = await phone.take();
	await phone.call('browserControl', { action: 'handBack', lease: lease.id });
	late.resolve({ page, sequence: 9, width: 1, height: 1, data: 'private-page' });
	expect((await waiting).frame).toBeNull();
});

test('an unapproved or revoked device gets nothing, and losing approval ends its control', async () => {
	const { approved, gate, view, viewer } = await streamFixture();
	const stranger = viewer('never-approved');
	for (const [method, input] of [
		['browserStatus', {}],
		['browserFrame', { after: 0 }],
		['browserControl', { action: 'take', size: { width: 390, height: 700 } }],
		['browserReload', {}],
		['browserEnd', {}]
	] as const)
		await expect(stranger.call(method, input)).rejects.toMatchObject({ code: 'revoked' });
	expect([view.frame, view.status].map((asked) => asked.mock.calls.length)).toEqual([0, 0]);
	const phone = viewer();
	const { lease } = await phone.take();
	approved.delete('phone-one');
	const input = { lease: lease.id, page, sequence: 1, events: [tap] };
	await expect(phone.call('browserInput', input)).rejects.toMatchObject({ code: 'revoked' });
	expect(view.input).not.toHaveBeenCalled();
	expect(gate.status()).toBe('verification-required');
});

test('a dropped or silent connection keeps the agent out until a person returns', async () => {
	vi.useFakeTimers();
	for (const silent of [false, true]) {
		const { gate, page: done, viewer } = await streamFixture({ silenceMs: 3_000 });
		const phone = viewer();
		await phone.take();
		if (silent) await vi.advanceTimersByTimeAsync(5_000);
		else await phone.close();
		expect(gate.status()).toBe('verification-required');
		expect(await gate.read(read)).toBeUndefined();
		expect(done).toEqual(['390x700', '1280x800']);
		const back = viewer('phone-two');
		expect(await back.call('browserStatus')).toMatchObject({ state: 'held', held: 'connection' });
		const { lease } = await back.take();
		await back.call('browserControl', { action: 'handBack', lease: lease.id });
		expect(await gate.read(read)).toBe('reviewed result');
	}
});

test('a connection that ends while the agent is still stopping never gets control', async () => {
	const { gate, viewer } = await streamFixture();
	const output = Promise.withResolvers<string>();
	const reading = gate.read(async () => output.promise);
	const phone = viewer();
	const taking = phone.take();
	const outcome = expect(taking).rejects.toMatchObject(denied);
	await vi.waitFor(() => expect(gate.status()).toBe('draining'));
	expect((await phone.call('browserStatus')).state).toBe('taking-control');
	await phone.close();
	output.resolve('late');
	await outcome;
	expect(await reading).toBeUndefined();
	expect(gate.status()).toBe('verification-required');
});

test('repeated, late and foreign input is refused, and input stops with the control', async () => {
	vi.useFakeTimers();
	const { gate, page: done, view, viewer } = await streamFixture({ silenceMs: 600_000 });
	const phone = viewer();
	const { lease } = await phone.take();
	const send = (sequence: number, events: object[] = [tap], id = lease.id) =>
		phone.call('browserInput', { lease: id, page, sequence, events });
	await send(2);
	await expect(send(2)).rejects.toMatchObject(denied);
	await expect(send(1)).rejects.toMatchObject(denied);
	await expect(send(3, [tap], randomUUID())).rejects.toMatchObject(denied);
	await expect(send(3, [{ type: 'evaluate' }])).rejects.toMatchObject({ code: 'invalid-message' });
	const slow = Promise.withResolvers<boolean>();
	view.input.mockReturnValueOnce(slow.promise);
	const last = expect(send(3, [tap, { type: 'text', text: 'too late' }])).rejects.toMatchObject(
		denied
	);
	await vi.advanceTimersByTimeAsync(5 * 60_000);
	expect(gate.status(), 'the check waits for the event in progress').toBe('disposing');
	slow.resolve(true);
	await last;
	await vi.advanceTimersByTimeAsync(0);
	expect(done).toEqual(['390x700', 'tap', '1280x800', 'checked']);
	expect((await phone.take()).state, 'control can be taken again').toBe('controlling');
});

test('loading a page another way keeps control, and a second time asks the iPhone', async () => {
	const { page: done, session, state, viewer } = await streamFixture();
	const phone = viewer();
	await expect(phone.call('browserReload')).rejects.toMatchObject(denied);
	await phone.take();
	expect((await phone.call('browserReload')).state).toBe('controlling');
	expect(done).toEqual(['390x700', '1280x800', 'reopened', '390x700']);
	expect(await phone.call('browserReload')).toEqual({
		state: 'approval',
		address: '',
		continues: true
	});
	expect(session.renew).toHaveBeenCalledOnce();
	state.phase = 'open';
	expect(await phone.call('browserStatus')).toMatchObject({ state: 'held', held: 'reload' });
});

test('closing the browser says whether it was saved, and nothing is shown afterwards', async () => {
	const { state, viewer } = await streamFixture();
	const phone = viewer();
	state.sequence = 1;
	expect(await phone.call('browserEnd')).toEqual({ state: 'ended', address: '', saved: true });
	expect((await phone.call('browserFrame', { after: 0 })).frame).toBeNull();
	const ends = { saved: { saved: true }, unsaved: { saved: false }, stopped: { saved: false } };
	const never = { refused: { unopened: 'refused' }, expired: { unopened: 'other' } };
	for (const [reason, said] of Object.entries({ ...ends, ...never })) {
		state.closed = reason as typeof state.closed;
		const status = await phone.call('browserStatus');
		expect(status, reason).toEqual({ state: 'ended', address: '', ...said });
	}
});

test('typing stops when another page opens, and the person has to look first', async () => {
	const { page: done, open, state, view, viewer } = await streamFixture();
	const phone = viewer();
	const { lease } = await phone.take();
	const send = (sequence: number, seen: string) => {
		const events = [tap, { type: 'text', text: 'synthetic' }, { type: 'key', key: 'Enter' }];
		return phone.call('browserInput', { lease: lease.id, page: seen, sequence, events });
	};
	view.input.mockImplementationOnce(async () => {
		open.page = 'b'.repeat(16);
		return true;
	});
	expect(await send(1, page), 'the rest of the batch is dropped').toEqual({ accepted: false });
	expect(done).toEqual(['390x700']);
	state.sequence = 1;
	const { frame } = await phone.call('browserFrame', { after: 0 });
	expect(await send(2, frame.page)).toEqual({ accepted: true });
	expect(done).toEqual(['390x700', 'tap', 'text', 'key']);
});
