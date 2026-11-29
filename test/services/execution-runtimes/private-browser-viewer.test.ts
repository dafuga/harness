import { createHash } from 'node:crypto';
import { once } from 'node:events';
import { readFile, rm, writeFile } from 'node:fs/promises';
import { request } from 'node:http';
import { join } from 'node:path';
import { PassThrough } from 'node:stream';
import { expect, test, vi } from 'vitest';
import { WebSocket } from 'ws';
import { ViewerDeviceRepository } from '../../../src/repositories/execution-runtimes/ViewerDeviceRepository';
import { PrivateBrowserGateService } from '../../../src/services/execution-runtimes/PrivateBrowserGateService';
import { PrivateBrowserViewerService } from '../../../src/services/execution-runtimes/PrivateBrowserViewerService';
import { serveCredentialBroker } from '../../../src/workflows/accounts-access/serveCredentialBroker';
import { agentRequest, verifyFixtureViewerGrant } from '../../support/credential-vault/broker';
import { FakePhone } from '../../support/credential-vault/phone';
import { createTempDirectory } from '../../support/temporary';

const host = 'private-viewer.example.test';
const origin = `https://${host}`;
const deviceId = 'vault-approver';
const proof = { host, 'cf-access-jwt-assertion': 'synthetic-access-assertion' };

test('the broker agent route files a Tracker flag and waits for paired Done', async () => {
	const root = await createTempDirectory('private-viewer-flag-', '/tmp');
	const fixture = await brokerWithViewer(root);
	try {
		const [accepted, receipt] = await agentRequest(fixture.agentSocket, '/private-entry');
		expect(accepted).toBe(202);
		const { requestId } = receipt as { requestId: string };
		await expectAgentReadPaused(fixture.agentSocket);
		const args = await readFile(fixture.args, 'utf8');
		expect(args.split('\n').slice(0, 3)).toEqual([
			'flag',
			'fixture1',
			`Open the private browser to enter the requested information and tap Done. ${origin}/`
		]);
		expect(args).not.toContain(requestId);
		expect(args).not.toContain(fixture.token);
		await verifyFixtureViewerGrant(fixture.broker.socket, fixture.phone, origin, fixture.code);
		const done = await http(
			fixture.broker.viewerPort!,
			`/private/${requestId}/done`,
			{ ...proof, origin, cookie: `__Host-harness_viewer=${fixture.token}` },
			'POST'
		);
		expect(done.status).toBe(204);
		expect(await agentRequest(fixture.agentSocket, '/read')).toEqual([
			200,
			{ result: 'reviewed result' }
		]);
	} finally {
		await fixture.broker.close();
		await rm(root, { recursive: true, force: true });
	}
});

async function brokerWithViewer(root: string) {
	const executable = join(root, 'tracker');
	await writeFile(executable, '#!/bin/sh\nprintf "%s\\n" "$@" > "$0.args"\n', { mode: 0o700 });
	const devices = new ViewerDeviceRepository(join(root, 'pairing'));
	const pairing = devices.request();
	const phone = new FakePhone();
	const trust = join(root, 'trust');
	await writeFile(
		trust,
		JSON.stringify({
			devices: [{ id: phone.deviceId, role: 'approver', signingKey: phone.signingKey }]
		})
	);
	const agentSocket = join(root, 'agent.sock');
	const agentUid = process.getuid?.() === 65534 ? 65533 : 65534;
	const broker = await serveCredentialBroker({
		socket: join(root, 'vault', 'broker.sock'),
		state: root,
		trust,
		origin,
		privateBrowserExecutor: {
			agent: {
				socketPath: agentSocket,
				agentUid,
				deviceId: phone.deviceId,
				peerUid: () => agentUid,
				reviewedRead: async () => 'reviewed result'
			},
			cleanup: viewerCleanup,
			reviewedField: () => undefined,
			submitField: async () => undefined,
			viewer: {
				port: 0,
				assets: root,
				pairedDevice: 'vault',
				remote: {
					host,
					devices,
					authorize: async (assertion) =>
						assertion === proof['cf-access-jwt-assertion'] ? Date.now() + 10_000 : undefined
				},
				tracker: { executable, item: 'fixture1' },
				pipe: () => {
					throw new Error('No screen was requested');
				},
				prepare: () => expectAgentReadPaused(agentSocket)
			}
		}
	});
	return { broker, agentSocket, args: `${executable}.args`, phone, ...pairing };
}

const viewerCleanup = {
	revokeInput: async () => undefined,
	disposeForm: async () => undefined,
	verifyResult: async () => true
};

async function expectAgentReadPaused(socket: string): Promise<void> {
	expect((await agentRequest(socket, '/read'))[0]).toBe(409);
}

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
	const gate: PrivateBrowserGateService = new PrivateBrowserGateService({
		revokeInput: async () => viewer.revoke(),
		disposeForm,
		verifyResult: async () => true
	});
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

function http(port: number, path: string, headers: Record<string, string>, method = 'GET') {
	return new Promise<{ status?: number; body: string }>((done, reject) => {
		request({ hostname: '127.0.0.1', port, path, headers, method }, (response) => {
			let body = '';
			response.on('data', (data: Buffer) => (body += data.toString()));
			response.on('end', () => done({ status: response.statusCode, body }));
		})
			.on('error', reject)
			.end();
	});
}
