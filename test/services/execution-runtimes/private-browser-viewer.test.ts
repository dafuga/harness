import { createHash } from 'node:crypto';
import { once } from 'node:events';
import { rm } from 'node:fs/promises';
import { request } from 'node:http';
import { join } from 'node:path';
import { PassThrough } from 'node:stream';
import { expect, test, vi } from 'vitest';
import { WebSocket } from 'ws';
import { ViewerDeviceRepository } from '../../../src/repositories/execution-runtimes/ViewerDeviceRepository';
import { PrivateBrowserGateService } from '../../../src/services/execution-runtimes/PrivateBrowserGateService';
import { PrivateBrowserViewerService } from '../../../src/services/execution-runtimes/PrivateBrowserViewerService';
import { createTempDirectory } from '../../support/temporary';

const host = 'private-viewer.example.test';
const origin = `https://${host}`;
const deviceId = 'vault-approver';
const proof = { host, 'cf-access-jwt-assertion': 'synthetic-access-assertion' };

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
	const gate = new PrivateBrowserGateService({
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
