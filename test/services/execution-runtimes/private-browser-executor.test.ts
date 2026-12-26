import { existsSync, readFileSync, rmSync, statSync } from 'node:fs';
import { connect } from 'node:net';
import { join } from 'node:path';
import { afterAll, beforeAll, expect, test } from 'vitest';
import { startRelay, type RelayFixture } from '../../../packages/relay/test/support/relayFixture';
import { privateBrowserPhonePaths as paths } from '../../../src/services/execution-runtimes/PrivateBrowserPhoneService';
import { privateBrowserExecutorFixture } from '../../support/credential-vault/broker';
import { relayedBrowser, settle, watch } from '../../support/privateBrowserRelay';
import { syntheticPhone } from '../../support/protectedChromeUnlock';
import { createTempDirectory } from '../../support/temporary';
import { picture, viewableBrowser } from '../../support/viewableBrowser';

/** The whole executor: real relay, broker, phone signatures and profile keeper. The page is synthetic. */
let relay: RelayFixture;
beforeAll(async () => void (relay = await startRelay()), 60_000);
afterAll(() => relay?.stop());

const quiet = async () => undefined;

const lines = (path: string) =>
	readFileSync(path, 'utf8')
		.trim()
		.split('\n')
		.map((line) => JSON.parse(line) as Record<string, unknown>);

/** The person types the code into the iPhone Vault, which signs it. */
function grantFrom(phone: ReturnType<typeof syntheticPhone>, port: number) {
	const post = async (path: string, body: object) => {
		const headers = { 'content-type': 'application/json' };
		const call = { method: 'POST', headers, body: JSON.stringify(body) };
		const reply = await fetch(`http://127.0.0.1:${port}${path}`, call);
		return (await reply.json()) as { nonce: string; status: string };
	};
	return async (code: string) => {
		const ask = { path: paths.viewerGrant, expiresAt: Date.now() + 20_000 };
		const { nonce } = await post(paths.challenge, phone.proof(paths.challenge, ask));
		return (await post(paths.viewerGrant, phone.proof(paths.viewerGrant, { code }, nonce))).status;
	};
}

async function executor(reopen = 0, registered = true) {
	const state = await createTempDirectory('pb-executor-', '/tmp');
	const phone = syntheticPhone();
	const browser = viewableBrowser(state, phone.origin, reopen);
	const hub = registered ? await relayedBrowser(relay, state) : undefined;
	const page = { good: true };
	const viewers = { origin: relay.origin, name: 'Private browser', browser: browser.container };
	const broker = await privateBrowserExecutorFixture(state, phone.device, undefined, {
		origin: phone.origin,
		phonePort: 0,
		container: browser.container,
		viewers,
		cardDriver: {
			cleanup: { revokeInput: quiet, disposeForm: quiet, verifyResult: async () => page.good },
			reviewedField: () => undefined,
			submitField: quiet
		}
	});
	const grant = grantFrom(phone, broker.phonePort!);
	const status = async () =>
		(await broker.agent('/status', 'GET'))[1] as Record<string, unknown> & {
			profile: { phase: string; reason?: string };
		};
	const open = async (task?: object) => {
		expect((await broker.agent('/open', 'POST', task))[0]).toBe(202);
		const approve = await phone.decision(() => connect(broker.phonePort!, '127.0.0.1'));
		expect(await approve()).toEqual({ status: 'completed' });
	};
	const viewer = async () => {
		await expect.poll(async () => (await status()).viewers, settle).toBe('online');
		const credentials = await hub!.connect();
		const waiting = await watch(credentials);
		expect(await grant(await waiting.show())).toBe('approved');
		return watch(credentials);
	};
	const records = join(state, 'private-browser-switches.jsonl');
	const switches = () => (existsSync(records) ? lines(records) : []);
	const close = async () => {
		await broker.close();
		rmSync(state, { recursive: true, force: true });
	};
	return { ...broker, hub, browser, page, grant, status, open, viewer, records, switches, close };
}

test('an approved device watches, takes over, hands back and ends, and a new session works', async () => {
	const run = await executor();
	const { agent, browser, close } = run;
	try {
		await run.open();
		expect(await run.grant('000000'), 'no device waits for a code').toBe('unavailable');
		const viewer = await run.viewer();
		const seen = await viewer.call('browserFrame', { after: 0 });
		expect([seen.status.state, seen.frame.data]).toEqual(['watching', picture]);
		expect(await agent('/person')).toEqual([202, { asked: true }]);
		expect(await viewer.call('browserStatus')).toMatchObject({ need: true });

		const { lease } = await viewer.take();
		expect((await agent('/read'))[0], 'the agent is stopped').toBe(409);
		expect((await agent('/person'))[0]).toBe(409);
		const events = [{ type: 'text', text: 'synthetic' }];
		const batch = { lease: lease.id, page: browser.page, sequence: 1, events };
		expect(await viewer.call('browserInput', batch)).toEqual({ accepted: true });
		await viewer.call('browserControl', { action: 'handBack', lease: lease.id });
		await expect.poll(async () => (await run.status()).phase, settle).toBe('ready');
		expect(browser.reached).toEqual(['started light', '390x700', 'text', '1280x800']);
		expect(await agent('/read')).toEqual([200, { result: 'ordinary result' }]);
		expect((await viewer.call('browserStatus')).need, 'a person was there').toBeUndefined();

		expect(await viewer.call('browserEnd')).toMatchObject({ state: 'ended', saved: true });
		expect((await run.status()).profile).toMatchObject({ phase: 'locked', reason: 'saved' });
		expect((await viewer.call('browserFrame', { after: 0 })).frame).toBeNull();
		await run.open();
		expect(await viewer.call('browserStatus')).toMatchObject({ state: 'watching' });
		expect(await agent('/read')).toEqual([200, { result: 'ordinary result' }]);
		viewer.connection.close();
	} finally {
		await close();
	}
}, 60_000);

test('the list says the task and the state, and nothing once the session is over', async () => {
	const run = await executor();
	const { agent, close } = run;
	const says = (facts: object) => expect.poll(run.hub!.listed, settle).toEqual(facts);
	const task = { taskTitle: 'Check a date', agentName: 'Architect' };
	try {
		for (const wrong of [{ state: 'live' }, { taskTitle: 'a\nb' }, { address: 'shop.example' }])
			expect(await agent('/open', 'POST', wrong)).toEqual([400, { error: 'Body not allowed' }]);
		expect((await agent('/read', 'POST', task))[0]).toBe(400);
		expect((await run.status()).profile.phase).toBe('locked');
		await says({});
		await agent('/open', 'POST', task);
		await says({ ...task, state: 'needs' });
		expect((await agent('/open', 'POST', { taskTitle: 'Another' }))[0]).toBe(409);
		await agent('/close');
		await says({});
		await run.open(task);
		await says({ ...task, state: 'live' });
		await agent('/person');
		await says({ ...task, state: 'needs' });
		const viewer = await run.viewer();
		const { lease } = await viewer.take();
		await says({ ...task, state: 'paused' });
		await viewer.call('browserControl', { action: 'handBack', lease: lease.id });
		await says({ ...task, state: 'live' });
		await viewer.call('browserEnd');
		await says({});
		await run.open();
		await says({ state: 'live' });
		viewer.connection.close();
	} finally {
		await close();
	}
}, 60_000);

test('at a Google sign-in Harness opens full Chrome once, and writes down why', async () => {
	const { agent, browser, open, switches, records, close } = await executor(1);
	try {
		await open();
		await agent('/read');
		browser.state.address = 'accounts.google.com/signin';
		expect((await agent('/read'))[0]).toBe(200);
		await expect.poll(switches, settle).toHaveLength(1);
		expect(switches()[0]).toEqual({
			at: expect.any(String),
			startedBy: 'harness',
			reason: 'sign-in',
			outcome: 'switched',
			browser: 'full'
		});
		expect(statSync(records).mode & 0o777).toBe(0o600);
		await expect.poll(async () => (await agent('/read'))[0], settle).toBe(200);
		expect(browser.reached.filter((step) => step === 'reopened')).toHaveLength(1);
	} finally {
		await close();
	}
}, 60_000);

test('without approval for a switch a person is asked, and full Chrome needs the iPhone', async () => {
	const { agent, browser, open, viewer: approved, switches, status, close } = await executor();
	try {
		await open();
		const viewer = await approved();
		browser.state.failed = true;
		await agent('/read');
		await expect.poll(async () => (await viewer.call('browserStatus')).need, settle).toBe(true);
		await agent('/read');
		expect(switches()).toMatchObject([{ reason: 'page-failed', outcome: 'approval-needed' }]);
		await viewer.take();
		expect(await viewer.call('browserReload')).toMatchObject({ state: 'approval' });
		expect((await status()).profile.phase).toBe('waiting');
		expect(browser.reached).not.toContain('reopened');
		expect(browser.reached.at(-1)).toBe('started full');
		expect((await agent('/read'))[0]).toBe(409);
		viewer.connection.close();
	} finally {
		await close();
	}
}, 60_000);

test('a browser that dies under a person leaves the agent out, and the next session recovers', async () => {
	const { agent, browser, page, open, viewer: approved, status, close } = await executor();
	try {
		await open();
		const viewer = await approved();
		const { lease: lost } = await viewer.take();
		await browser.crash();
		await expect.poll(async () => (await viewer.call('browserStatus')).state, settle).toBe('ended');
		expect((await status()).profile).toMatchObject({ phase: 'locked', reason: 'stopped' });
		page.good = false;
		await open();
		await expect.poll(async () => (await viewer.call('browserStatus')).state, settle).toBe('held');
		expect((await agent('/read'))[0], 'nobody checked that page').toBe(409);
		const old = {
			lease: lost.id,
			page: browser.page,
			sequence: 9,
			events: [{ type: 'text', text: 'late' }]
		};
		await expect(viewer.call('browserInput', old), 'control has ended').rejects.toMatchObject({
			code: 'method-denied'
		});
		page.good = true;
		const { lease } = await viewer.take();
		await viewer.call('browserControl', { action: 'handBack', lease: lease.id });
		await expect.poll(async () => (await agent('/read'))[0], settle).toBe(200);
		viewer.connection.close();
	} finally {
		await close();
	}
}, 60_000);

test('without the installed relay identity the executor does not start', async () => {
	await expect(executor(0, false)).rejects.toThrow('relay identity is missing');
});
