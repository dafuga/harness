import { expect, test, vi } from 'vitest';
import { streamFixture } from '../../support/privateBrowserStream';

const denied = { code: 'method-denied' };

test('a page someone left behind is shown only to their device until another takes control', async () => {
	const { state, view, viewer } = await streamFixture();
	const [phone, other] = [viewer(), viewer('phone-two')];
	state.sequence = 1;
	await phone.take();
	await phone.close();
	const look = (at: typeof phone) => at.call('browserFrame', { after: 0 });
	const hidden = { status: { state: 'held', address: '', held: 'connection' }, frame: null };
	expect(await look(other)).toEqual(hidden);
	expect([view.frame, view.status].map((asked) => asked.mock.calls.length)).toEqual([0, 1]);
	const again = viewer();
	expect((await look(again)).frame.data).toBe('picture-1');
	const sized = Promise.withResolvers<undefined>();
	view.size.mockClear().mockReturnValueOnce(sized.promise);
	const taking = other.take();
	await vi.waitFor(() => expect(view.size).toHaveBeenCalled());
	const early = { status: { state: 'taking-control', address: '' }, frame: null };
	expect(await look(other), 'not before control is given').toEqual(early);
	sized.resolve(undefined);
	await taking;
	expect((await look(other)).frame.data).toBe('picture-1');
	await other.close();
	expect((await look(again)).frame, 'now it is what the other one left').toBeNull();
});

test('after an executor restart nobody sees the held page before taking control', async () => {
	const { state, viewer } = await streamFixture({ held: true });
	state.sequence = 1;
	const phone = viewer();
	const held = { state: 'held', address: '', held: 'start' };
	expect(await phone.call('browserFrame', { after: 0 })).toEqual({ status: held, frame: null });
	await phone.take();
	expect((await phone.call('browserFrame', { after: 0 })).frame.data).toBe('picture-1');
});

test('nobody else can end the session while a page is taken over, reopened or checked', async () => {
	const { gate, reopen, session, verifyResult, view, viewer } = await streamFixture();
	const [phone, other] = [viewer(), viewer('phone-two')];
	const refused = async (at: typeof phone) => {
		await expect(at.call('browserEnd')).rejects.toMatchObject(denied);
		expect(session.end).not.toHaveBeenCalled();
	};
	const sized = Promise.withResolvers<undefined>();
	view.size.mockReturnValueOnce(sized.promise);
	const taking = phone.take();
	await vi.waitFor(() => expect(view.size).toHaveBeenCalled());
	await refused(other);
	sized.resolve(undefined);
	const { lease } = await taking;
	const saved = Promise.withResolvers<'full'>();
	reopen.mockReturnValueOnce(saved.promise);
	const reloading = phone.call('browserReload');
	await vi.waitFor(() => expect(reopen).toHaveBeenCalled());
	expect((await other.call('browserStatus')).state).toBe('preparing');
	await refused(other);
	await refused(phone);
	saved.resolve('full');
	await reloading;
	const checked = Promise.withResolvers<boolean>();
	verifyResult.mockReturnValueOnce(checked.promise);
	const back = phone.call('browserControl', { action: 'handBack', lease: lease.id });
	await vi.waitFor(() => expect(verifyResult).toHaveBeenCalled());
	expect(gate.status()).toBe('disposing');
	await refused(other);
	checked.resolve(true);
	await back;
	expect((await other.call('browserEnd')).state).toBe('ended');
});
