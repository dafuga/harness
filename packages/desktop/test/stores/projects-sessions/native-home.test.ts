import { expect, test, vi } from 'vitest';
import { createNativeHomeStore } from '../../../src/lib/stores/projects-sessions/nativeHome.svelte';
import { nativeHomeReader } from '../../../src/lib/development-tooling/tracker-inbox/nativeHomeReader';
import type { Environment } from '../../../src/models/development-tooling/Environment.types';

const snapshot = { openAsks: [] };

function phone(state: string) {
	const read = vi.fn(async () => snapshot);
	const send = vi.fn();
	const environment = {
		kind: 'capacitor',
		local: false,
		bridge: undefined,
		trackerHome: { read, send },
		phone: { status: async () => ({ state }) }
	} as unknown as Environment;
	return { environment, read, send };
}

test('an iPhone asks nothing of a computer it has not reached', async () => {
	for (const state of ['unpaired', 'pairing', 'connecting', 'offline', 'revoked']) {
		const { environment, read } = phone(state);
		expect(await nativeHomeReader(environment).read(), state).toBeNull();
		expect(read, state).not.toHaveBeenCalled();
	}
});

test('a connected iPhone reads its Home and writes through the same computer', async () => {
	const { environment, read, send } = phone('online');
	const reader = nativeHomeReader(environment);
	expect(await reader.read()).toBe(snapshot);
	expect(read).toHaveBeenCalledOnce();
	expect(reader.send).toBe(send);
});

test('the Mac app reads this Mac, with its pushes, and a preview reads nothing', async () => {
	const inbox = { detail: vi.fn() };
	const homeSnapshot = vi.fn(async () => snapshot);
	const reader = nativeHomeReader({
		kind: 'electron',
		local: true,
		bridge: { homeSnapshot, trackerInbox: inbox }
	} as unknown as Environment);
	expect(await reader.read()).toBe(snapshot);
	expect(reader.inbox).toBe(inbox);
	const preview = nativeHomeReader({ kind: 'web', local: true, bridge: undefined } as Environment);
	expect(await preview.read()).toBeNull();
	expect(preview.send).toBeUndefined();
});

test('one reading serves Home and the dock, and a sent message keeps its receipt', async () => {
	const homeChat = vi.fn(async ({ id }: { id: string }) => ({ id, status: 'accepted' as const }));
	const answers = [snapshot, null];
	const store = createNativeHomeStore(() => ({
		read: async () => answers.shift() as never,
		send: homeChat as never
	}));
	const leave = store.showSchemePage();
	expect(store.onSchemePage).toBe(true);
	leave();
	expect(store.onSchemePage).toBe(false);
	const stop = store.start();
	await vi.waitFor(() => expect(store.settled).toBe(true));
	expect(store.home).toEqual(snapshot);
	await store.send({ id: 'message-1' } as never);
	expect(await store.receipt('message-1')).toEqual({ id: 'message-1', status: 'accepted' });
	// A computer that stops answering leaves nothing current behind.
	await vi.waitFor(() => expect(store.home).toBeNull());
	expect(await store.receipt('message-2')).toEqual({ id: 'message-2', status: 'unconfirmed' });
	stop();
});

test('native sign-in uses the Hub card and keeps both native sign-in paths', async () => {
	const { render } = await import('svelte/server');
	const { default: AccountSignIn } =
		await import('../../../src/components/accounts-access/AccountSignIn.svelte');
	const { body } = render(AccountSignIn, {
		props: {
			status: { state: 'signed-out', configured: true },
			error: '',
			busy: false,
			connect: vi.fn(),
			retry: vi.fn(),
			cancel: vi.fn()
		}
	});
	expect(body).toContain('Harness Hub');
	expect(body).toContain('See what your agents are doing');
	expect(body).toContain('Sign in with Google');
	expect(body).toContain('Use a one-time code');
	expect(body).not.toContain('Cancel');
	expect(body).not.toContain('Try again');
});

test('Personal needs an online opted-in device and discards a response after changing computers', async () => {
	const { environment } = phone('online');
	const current = {
		state: 'online',
		host: { id: 'one' },
		device: { id: 'device' },
		methods: ['personalTasks']
	};
	const call = vi.fn(async () => ({ version: 1, status: 'ready' }));
	Object.assign(environment, {
		account: true,
		personalTasks: call,
		phone: { status: async () => current }
	});
	const reader = nativeHomeReader(environment);
	const list = () => reader.personalTasks!({ version: 1, action: 'list' });
	expect(await list()).toMatchObject({ status: 'ready' });
	current.state = 'offline';
	expect(await list()).toMatchObject({ status: 'unavailable' });
	current.state = 'online';
	current.methods = [];
	expect(await list()).toMatchObject({ status: 'unavailable' });
	current.methods = ['personalTasks'];
	call.mockImplementationOnce(async () => {
		current.host.id = 'two';
		return { version: 1, status: 'ready' };
	});
	expect(await list()).toMatchObject({ status: 'unavailable' });
	expect(call).toHaveBeenCalledTimes(2);
});
