import { randomUUID } from 'node:crypto';
import { expect, test } from 'vitest';
import type { RemoteBrowserFrame } from '../../../packages/remote/src/models/networking-security/RemoteBrowser.types';
import type { SecurePacket } from '../../../packages/remote/src/models/networking-security/RemoteSecure.types';
import { remoteKeys } from '../../../packages/remote/src/utils/networking-security/remoteKeys';
import { channelPair, sealed } from '../../../packages/remote/test/support/channelPair';
import { expectNoPlaintext } from '../../../packages/remote/test/support/plaintextCanary';
import { viewerSession } from '../../../src/services/execution-runtimes/private-browser-stream-service/viewerSession';
import { type Answer, streamFixture } from '../../support/privateBrowserStream';

const page = 'a'.repeat(16);
const secrets = {
	picture: 'synthetic-picture-canary-of-a-private-page',
	typed: 'synthetic-typed-password-canary',
	address: 'canary.shop.example/account-page'
};

interface Sealed {
	type: string;
	id: string;
	ok: boolean;
	value: Answer & { frame: RemoteBrowserFrame | null; epoch: string; sequence: number };
}

/** A phone, the relay in the middle that keeps everything it can see, and the executor. */
async function relayed(deviceId: string) {
	const run = await streamFixture();
	const { host, device } = await channelPair();
	const relay = { seen: [] as string[], toDevice: 0 };
	const answers: Sealed[] = [];
	const names = {
		host: { id: 'a'.repeat(40), name: 'Synthetic host', platform: 'linux' },
		device: { id: deviceId, name: 'Synthetic phone' }
	} as Parameters<typeof viewerSession>[1];
	const sending: Promise<unknown>[] = [];
	const link = viewerSession(
		run.stream,
		names,
		(text) =>
			void sending.push(
				host.seal(text, (packet: SecurePacket) => {
					relay.seen.push(JSON.stringify(packet));
					relay.toDevice += 1;
					sending.push(
						device.open(packet).then((open) => open && answers.push(JSON.parse(open) as Sealed))
					);
				})
			),
		() => undefined
	);
	const call = async (method: string, input: object = {}, id = randomUUID()) => {
		const packets: SecurePacket[] = [];
		await device.seal(JSON.stringify({ type: 'request', id, method, input }), (packet) => {
			relay.seen.push(JSON.stringify(packet));
			packets.push(packet);
		});
		for (const packet of packets) {
			const text = await host.open(packet);
			if (text) await link.receive(text);
		}
		for (let done = 0; done < sending.length; done++) await sending[done];
		return answers.filter((answer) => answer.id === id).at(-1)!;
	};
	const client = { kind: 'web', name: 'fixture' };
	const attached = await call('session.attach', { protocol: 1, client, resume: null });
	expect(attached).toMatchObject({ ok: true });
	return { ...run, relay, call, link, answers };
}

test('the relay sees only sealed packets of the picture, the address and the typing', async () => {
	const { view, call, relay, answers } = await relayed('phone-one');
	view.frame.mockResolvedValue({
		page,
		sequence: 5,
		width: 1280,
		height: 800,
		data: secrets.picture
	});
	view.status.mockResolvedValue({ address: secrets.address } as never);
	const shown = await call('browserFrame', { after: 0 });
	expect(shown.value.frame?.data).toBe(secrets.picture);
	const taken = await call('browserControl', { action: 'take', size: { width: 390, height: 700 } });
	const events = [{ type: 'text', text: secrets.typed }];
	const typed = { lease: taken.value.lease.id, page, sequence: 1, events };
	expect((await call('browserInput', typed)).ok).toBe(true);
	expect(view.input).toHaveBeenCalledWith(page, events[0]);
	expect(relay.seen.length).toBeGreaterThan(6);
	expectNoPlaintext(relay.seen, [...Object.values(secrets), 'browserInput', 'browserFrame']);
	expect(JSON.stringify(answers)).toContain(secrets.picture);
});

test('a device the iPhone did not approve gets no picture, sealed or not', async () => {
	const { call, view, relay } = await relayed('never-approved');
	view.frame.mockResolvedValue({ page, sequence: 5, width: 1, height: 1, data: secrets.picture });
	expect(await call('browserFrame', { after: 0 })).toMatchObject({
		ok: false,
		error: { code: 'revoked' }
	});
	expect(view.frame).not.toHaveBeenCalled();
	expectNoPlaintext(relay.seen, [secrets.picture]);
	// Nothing that another device sealed can be opened, whatever name it uses.
	const known = await remoteKeys();
	const { host, device } = await channelPair({ hostPins: known.publicKey });
	const [packet] = await sealed(device, 'synthetic request');
	await expect(host.open(packet)).rejects.toThrow();
});

test('pictures are pulled one at a time and never queued, repeated or stored', async () => {
	const { state, call, view, relay, answers, link } = await relayed('phone-one');
	const before = relay.toDevice;
	for (let made = 0; made < 500; made++) state.sequence += 1;
	await new Promise((done) => setTimeout(done, 20));
	expect(relay.toDevice, 'nothing is sent that was not asked for').toBe(before);
	const id = randomUUID();
	expect((await call('browserFrame', { after: 0 }, id)).value.frame?.data).toBe('picture-500');
	expect(view.frame).toHaveBeenCalledTimes(1);
	state.sequence += 1;
	const again = await call('browserFrame', { after: 0 }, id);
	expect(again.value.frame?.data, 'the same request is not answered from memory').toBe(
		'picture-501'
	);
	expect((await call('browserFrame', { after: 501 })).value.frame).toBeNull();
	expect(answers.filter((answer) => answer.type === 'event')).toEqual([]);
	const attached = await call('session.attach', {
		protocol: 1,
		client: { kind: 'web', name: 'fixture' },
		resume: { epoch: answers[0].value.epoch, sequence: 0 }
	});
	expect(attached.value.sequence, 'a reconnect has no picture to replay').toBe(0);
	link.close();
	await link.ended;
	const sent = relay.toDevice;
	await call('browserFrame', { after: 0 }).catch(() => undefined);
	expect(relay.toDevice).toBe(sent);
});
