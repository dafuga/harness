import { expect, test, vi } from 'vitest';
import { remoteIdentity, remoteKeys } from '../../../remote/src/index';
import { homeReadMethods } from '../../../remote/src/models/networking-security/RemoteValues';
import { setup } from '../remote-device-fixture';

const snapshot = { overview: { status: 'unavailable' }, agents: [], plans: [] };

test('an approved device of the account reads this computer’s Home view, read on every ask', async () => {
	const home = vi.fn(async () => snapshot);
	const s = await setup(false, false, home);
	const phone = s.phone();
	const attachment = await phone.attach();
	expect(attachment.methods).toContain('homeSnapshot');
	expect(await phone.client.request('homeSnapshot')).toEqual(snapshot);
	expect(await phone.client.request('homeSnapshot')).toEqual(snapshot);
	expect(home).toHaveBeenCalledTimes(2);
}, 30000);

test('a computer that shares no Home view offers no such method and answers nothing', async () => {
	const s = await setup();
	const phone = s.phone();
	expect((await phone.attach()).methods).not.toContain('homeSnapshot');
	await expect(phone.client.request('homeSnapshot')).rejects.toMatchObject({
		code: 'method-denied'
	});
}, 30000);

test('a revoked device is not answered with the Home view', async () => {
	const home = vi.fn(async () => snapshot);
	const s = await setup(false, false, home);
	const phone = s.phone();
	await phone.attach();
	s.records.delete(s.deviceId);
	s.sessions.revoke(s.deviceId);
	await phone.client.request('homeSnapshot').catch(() => undefined);
	expect(home).not.toHaveBeenCalled();
}, 30000);

test.each(['ios', 'web', 'test'])(
	'an approved %s device answers an open ask with its stored platform',
	async (platform) => {
		const home = vi.fn(async () => snapshot);
		const homeChat = vi.fn(async (input: unknown) => ({
			id: (input as { id: string }).id,
			status: 'sent' as const
		}));
		const s = await setup(false, false, home, { homeChat });
		s.records.get(s.deviceId)!.platform = platform;
		const phone = s.phone();
		expect((await phone.attach()).methods).toContain('homeChat');
		const message = { id: '1', itemId: 'item', kind: 'answer', option: 1, answer_origin: 'mac' };
		expect(await phone.client.request('homeChat', message)).toEqual({ id: '1', status: 'sent' });
		expect(homeChat).toHaveBeenCalledExactlyOnceWith(message, platform);
	},
	30000
);

test('a computer without the Home writer offers no homeChat', async () => {
	const s = await setup(false, false, async () => snapshot);
	const phone = s.phone();
	expect((await phone.attach()).methods).not.toContain('homeChat');
	await expect(phone.client.request('homeChat', {})).rejects.toMatchObject({
		code: 'method-denied'
	});
}, 30000);

test('one Home read is its own request, offered without the whole Home view', async () => {
	const homeOpenAsks = vi.fn(async () => ({ version: 1, status: 'ready', asks: [] }));
	const s = await setup(false, false, undefined, { homeReads: { homeOpenAsks } });
	const phone = s.phone();
	const { methods } = await phone.attach();
	expect(methods).toContain('homeOpenAsks');
	expect(methods).not.toContain('homeSnapshot');
	expect(await phone.client.request('homeOpenAsks', { version: 1 })).toEqual({
		version: 1,
		status: 'ready',
		asks: []
	});
	expect(homeOpenAsks).toHaveBeenCalledExactlyOnceWith({ version: 1 });
	s.records.delete(s.deviceId);
	s.sessions.revoke(s.deviceId);
	await phone.client.request('homeOpenAsks', { version: 1 }).catch(() => undefined);
	expect(homeOpenAsks).toHaveBeenCalledTimes(1);
}, 30000);

test('a read that names a task gets that task over the encrypted connection', async () => {
	const homeTaskDetail = vi.fn(async () => ({ version: 1, status: 'ready', task: null }));
	const s = await setup(false, false, undefined, { homeReads: { homeTaskDetail } });
	const phone = s.phone();
	expect((await phone.attach()).methods).not.toContain('homeOpenAsks');
	const input = { version: 1, itemId: 'one' };
	expect(await phone.client.request('homeTaskDetail', input)).toMatchObject({ task: null });
	expect(homeTaskDetail).toHaveBeenCalledExactlyOnceWith(input);
	await expect(phone.client.request('homeOpenAsks', { version: 1 })).rejects.toMatchObject({
		code: 'method-denied'
	});
}, 30000);

test('a browser this Mac never approved, as of another account, reads nothing', async () => {
	const read = vi.fn(async () => ({ version: 1, status: 'ready' }));
	const homeReads = Object.fromEntries(homeReadMethods.map((method) => [method, read]));
	const homeChat = vi.fn();
	const s = await setup(false, false, undefined, { homeChat, homeReads });
	const keys = await remoteKeys();
	const stranger = s.phone(keys, await remoteIdentity(keys.publicKey));
	await stranger.handshake();
	const askAll = (client: typeof stranger.client) =>
		Promise.all(
			homeReadMethods.map((method) => client.request(method, { version: 1 }).catch(() => undefined))
		);
	await askAll(stranger.client);
	// Claiming an approved device's id gets only the handshake reply, which carries no data.
	const impostor = s.phone(keys, s.deviceId);
	await expect(impostor.attach()).rejects.toMatchObject({ code: 'deadline' });
	await askAll(impostor.client);
	expect(s.sent.map(({ packet }) => packet.type)).toEqual(['reject', 'accept']);
	expect(read).not.toHaveBeenCalled();
	expect(homeChat).not.toHaveBeenCalled();
}, 30000);
