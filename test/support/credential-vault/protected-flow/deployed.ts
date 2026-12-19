import { lstatSync } from 'node:fs';
import { join } from 'node:path';
import { homedir } from 'node:os';
import { agentRequest } from '../broker';
import type { isolatedFlow } from './fixture';

const hub = 'https://dafuga-harness.pages.dev';
const worker = 'https://harness-tracker-hub-duet-test.danielfugere28.workers.dev';
const testActor = 'google-110000000000000000001';

async function request(url: string, init: RequestInit, status: number) {
	const response = await fetch(url, {
		...init,
		redirect: 'manual',
		signal: AbortSignal.timeout(10000)
	});
	if (
		response.status !== status ||
		response.headers.has('location') ||
		response.redirected ||
		response.headers.get('content-type')?.split(';')[0] !== 'application/json'
	)
		throw Error('Unexpected HTTPS response ' + response.status);
	return response;
}

export async function ingress() {
	const empty = { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' };
	for (const path of ['assert', '/v1/device/bind', '/api/cloud-grants/list']) {
		await request(hub + '/api/protected-browser?path=' + encodeURIComponent(path), empty, 401);
	}
	await request(worker + '/api/cloud-grants/list', empty, 403);
}

// Only a separately staged TEST actor may bind. Never borrow the owner's login or agent socket.
function inputs() {
	const credential = process.env.HARNESS_PROTECTED_TEST_SESSION;
	const pin = process.env.HARNESS_PROTECTED_TEST_EXECUTOR_PIN;
	if (!credential?.match(/^[a-zA-Z0-9_-]{43}$/u) || !pin?.match(/^[a-zA-Z0-9_-]{87}$/u))
		throw Error('Missing isolated TEST session or disposable executor pin. Live proof not run.');
	return { credential, pin };
}
function agentSocket() {
	const folder = join(homedir(), '.local/state/harness/protected-e2e');
	const socket = join(folder, 'agent.sock');
	const dir = lstatSync(folder);
	if (
		!dir.isDirectory() ||
		dir.uid !== process.getuid?.() ||
		dir.mode & 0o077 ||
		!lstatSync(socket).isSocket()
	)
		throw Error('Private TEST agent required');
	return socket;
}

export async function deployedFlow(): Promise<Awaited<ReturnType<typeof isolatedFlow>>> {
	const { credential, pin } = inputs();
	const socket = agentSocket();
	const status = await request(
		hub + '/api/auth/status',
		{ headers: { authorization: 'Bearer ' + credential } },
		200
	);
	const { actor } = await status.json();
	if (actor?.id !== testActor || actor.emailVerified !== true)
		throw Error('Refusing non-fixture identity');
	const agent = (path: string) => agentRequest(socket, path, path === '/status' ? 'GET' : 'POST');
	const [code, state] = await agent('/status');
	if (
		code !== 200 ||
		!('profile' in state) ||
		(state.profile as { phase: string }).phase !== 'locked'
	)
		throw Error('TEST profile must start locked');
	let opened = false;
	return {
		pin,
		session: { credential, network: 'cloudflare' },
		async agent(path) {
			if (path === '/open') opened = true;
			const result = await agent(path);
			if (path === '/close' && result[0] === 200) opened = false;
			return result;
		},
		async post(path, body) {
			if (path !== 'request' && path !== 'status')
				throw Error('Phone traffic must use native HTTPS');
			return request(
				worker + '/api/cloud-grants/' + path,
				{ method: 'POST', headers: { 'content-type': 'application/json' }, body },
				path === 'request' ? 201 : 200
			);
		},
		async close() {
			if (opened && (await agent('/close'))[0] !== 200)
				throw Error('Could not lock disposable TEST profile');
		}
	};
}
