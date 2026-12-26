import { createHash } from 'node:crypto';
import { once } from 'node:events';
import { readFile, rm } from 'node:fs/promises';
import { request } from 'node:http';
import { join } from 'node:path';
import { PassThrough } from 'node:stream';
import { expect, test, vi } from 'vitest';
import { WebSocket } from 'ws';
import { ViewerDeviceRepository } from '../../../src/repositories/execution-runtimes/ViewerDeviceRepository';
import { releasedHold } from '../../support/releasedHold';
import { PrivateBrowserGateService } from '../../../src/services/execution-runtimes/PrivateBrowserGateService';
import { PrivateBrowserViewerService } from '../../../src/services/execution-runtimes/PrivateBrowserViewerService';
import { viewerSessionMs } from '../../../src/utils/execution-runtimes/createViewerAccess';
import { agentRequest } from '../../support/credential-vault/broker';
import {
	brokerWithViewer,
	expectAgentReadPaused,
	verifyFixtureViewerGrant,
	viewerHost as host,
	viewerOrigin as origin,
	viewerProof as proof
} from '../../support/credential-vault/viewer';
import { createTempDirectory } from '../../support/temporary';

const deviceId = 'vault-approver';

test('the broker agent route files a Tracker flag and waits for paired Done', async () => {
	const root = await createTempDirectory('private-viewer-flag-', '/tmp');
	let now = Date.now();
	const fixture = await brokerWithViewer(root, () => now);
	try {
		const port = fixture.broker.viewerPort!;
		const [accepted, receipt] = await agentRequest(fixture.agentSocket, '/private-entry');
		expect(accepted).toBe(202);
		const legacy = enroll(fixture.devices);
		expect((await http(port, '/viewer', { ...proof, cookie: legacy.cookie })).status).toBe(403);
		fixture.devices.revokeAll();
		const first = await requestViewerPairing(port);
		const { requestId } = receipt as { requestId: string };
		await expectAgentReadPaused(fixture.agentSocket);
		const args = await readFile(fixture.args, 'utf8');
		expect(args.split('\n').slice(0, 3)).toEqual([
			'flag',
			'fixture1',
			`Open the private browser to enter the requested information and tap Done. ${origin}/`
		]);
		expect(args).not.toContain(requestId);
		expect(args).not.toContain(first.cookie.split('=')[1]);
		const other = await requestViewerPairing(port);
		now += 60_000;
		await verifyFixtureViewerGrant(fixture.broker.socket, fixture.phone, origin, {
			code: first.code,
			otherCode: other.code
		});
		const done = await http(
			port,
			`/private/${requestId}/done`,
			{ ...proof, origin, cookie: first.cookie },
			'POST'
		);
		expect(done.status).toBe(204);
		expect(await agentRequest(fixture.agentSocket, '/read')).toEqual([
			200,
			{ result: 'reviewed result' }
		]);
		now += viewerSessionMs - 60_000;
		const next = await requestViewerPairing(port);
		await verifyFixtureViewerGrant(fixture.broker.socket, fixture.phone, origin, {
			code: next.code
		});
		expect((await agentRequest(fixture.agentSocket, '/private-entry'))[0]).toBe(202);
		expect((await http(port, '/viewer', { ...proof, cookie: first.cookie })).status).toBe(403);
		expect((await http(port, '/viewer', { ...proof, cookie: next.cookie })).status).toBe(200);
	} finally {
		await fixture.broker.close();
		await rm(root, { recursive: true, force: true });
	}
});

test('the paired viewer completes only the active private request and its screen closes before disposal', async () => {
	const root = await createTempDirectory('private-viewer-');
	const devices = new ViewerDeviceRepository(join(root, 'devices'), Date.now, 15 * 60_000);
	const first = enroll(devices);
	const second = enroll(devices);
	const screen = new PassThrough();
	const pipe = vi.fn(() => screen);
	const disposeForm = vi.fn(async () => {
		if (pipe.mock.calls.length) expect(screen.destroyed).toBe(true);
	});
	const gate: PrivateBrowserGateService = new PrivateBrowserGateService(
		{
			revokeInput: async () => viewer.revoke(),
			disposeForm,
			verifyResult: async () => true
		},
		releasedHold()
	);
	const viewer = new PrivateBrowserViewerService({
		assets: root,
		pipe,
		gate,
		deviceId,
		pairedDevice: createHash('sha256').update(first.token).digest('hex'),
		remote: {
			host,
			devices,
			authorize: async (token: string) =>
				token === proof['cf-access-jwt-assertion'] ? Date.now() + 10_000 : undefined
		}
	});
	try {
		const port = await viewer.listen(0);
		await gate.recover();
		const receipt = await gate.request(deviceId);
		const id = receipt!.requestId;
		viewer.show(id);
		await assertPrivateViewer(port, id, first.cookie, second.cookie);
		expect(gate.receipt()).toEqual({ requestId: id, outcome: 'completed' });
		expect(await gate.read(async () => 'reviewed result')).toBe('reviewed result');
		expect(disposeForm).toHaveBeenCalledTimes(2);
		expect(pipe).toHaveBeenCalledTimes(1);
	} finally {
		await viewer.close?.();
		await rm(root, { recursive: true, force: true });
	}
});

async function assertPrivateViewer(port: number, id: string, primary: string, other: string) {
	const path = `/private/${id}`;
	expect(await http(port, '/viewer', { ...proof, cookie: other })).toMatchObject({ status: 403 });
	const page = await http(port, '/viewer', { ...proof, cookie: primary });
	expect(page.status, 'the paired private view is available').toBe(200);
	expect(page.body).toContain('>Done</button>');
	expect(page.body).not.toContain(primary);
	expect(page.body).not.toContain(proof['cf-access-jwt-assertion']);
	const complete = { ...proof, cookie: primary, origin };
	for (const headers of [
		{ ...complete, cookie: '' },
		{ ...complete, cookie: other },
		{ ...complete, origin: 'https://foreign.example.test' },
		{ host, cookie: primary, origin }
	]) {
		expect(await http(port, `${path}/done`, headers, 'POST')).toMatchObject({ status: 403 });
	}
	expect(
		await http(port, '/private/00000000-0000-4000-8000-000000000000/done', complete, 'POST')
	).toMatchObject({ status: 403 });
	const socket = new WebSocket(`ws://127.0.0.1:${port}${path}/screen`, { headers: complete });
	try {
		await once(socket, 'open');
		const input = once(socket, 'message');
		socket.send(Buffer.from('synthetic input'));
		const [output] = await input;
		expect(Buffer.from(output).toString()).toBe('synthetic input');
		const closed = once(socket, 'close');
		expect(await http(port, `${path}/done`, complete, 'POST')).toMatchObject({ status: 204 });
		await closed;
		expect(await http(port, `${path}/done`, complete, 'POST')).toMatchObject({ status: 403 });
	} finally {
		socket.terminate();
	}
}

function enroll(devices: ViewerDeviceRepository) {
	const { code, token } = devices.request();
	expect(devices.approve(code)).toBe(true);
	return { token, cookie: `__Host-harness_viewer=${token}` };
}

async function requestViewerPairing(port: number) {
	const page = await http(port, '/', proof);
	const code = page.body.match(/>(\d{6})<\/p>/u)?.[1];
	const cookie = page.cookie?.split(';')[0];
	if (!code || !cookie) throw new Error('Expected a fresh pairing cookie and code');
	return { code, cookie };
}

function http(port: number, path: string, headers: Record<string, string>, method = 'GET') {
	return new Promise<{ status?: number; body: string; cookie?: string }>((done, reject) => {
		request({ hostname: '127.0.0.1', port, path, headers, method }, (response) => {
			let body = '';
			response.on('data', (data: Buffer) => (body += data.toString()));
			response.on('end', () =>
				done({ status: response.statusCode, body, cookie: response.headers['set-cookie']?.[0] })
			);
		})
			.on('error', reject)
			.end();
	});
}
