import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { randomInt } from 'node:crypto';
import { setTimeout as delay } from 'node:timers/promises';

export function pins(root: string) {
	const { signingKey, decisionKey } = JSON.parse(
		readFileSync(join(root, 'private-phone.json'), 'utf8')
	);
	if (
		signingKey === decisionKey ||
		![signingKey, decisionKey].every((key) => typeof key === 'string' && /^[\w-]{87}$/.test(key))
	)
		throw Error('Missing keys');
	return { signingKey, decisionKey };
}

type Proof = string | ((path: string, body: string, header: unknown) => Promise<unknown>);
function unauthorized(req: IncomingMessage, key: Proof) {
	return typeof key === 'string' && (!key || req.headers['x-harness-test'] !== key);
}
function checked(req: IncomingMessage, prefix: string, key: Proof) {
	const path = req.url?.slice(prefix.length);
	if (
		req.method !== 'POST' ||
		!req.url?.startsWith(prefix + '/') ||
		unauthorized(req, key) ||
		!path ||
		(!(typeof key === 'function' && /^\/control\/[a-z]+$/.test(path)) &&
			!/^\/v1\/(device|private-browser)\/[a-z-]+$/.test(path))
	)
		throw Error('unexpected route');
	return path;
}

async function forward(
	req: IncomingMessage,
	res: ServerResponse,
	{ port, path, key }: { port: number; path: string; key: Proof }
) {
	let body = '';
	for await (const chunk of req) {
		body += chunk;
		if (body.length > 524288) throw Error('too large');
	}
	if (typeof key === 'function') {
		const result = await key(path, body, req.headers['x-harness-test']);
		if (path.startsWith('/control/')) {
			res.writeHead(200, { 'content-type': 'application/json', 'cache-control': 'no-store' });
			res.end(JSON.stringify(result));
			return;
		}
	}
	const reply = await fetch('http://127.0.0.1:' + port + path, {
		method: 'POST',
		body,
		redirect: 'manual',
		headers: { 'content-type': 'application/json' }
	});
	if (typeof key === 'function' && reply.status !== 200)
		console.log('Broker response', path, reply.status);
	res.writeHead(reply.status, {
		'content-type': reply.headers.get('content-type') ?? '',
		'cache-control': 'no-store'
	});
	res.end(Buffer.from(await reply.arrayBuffer()));
}
export async function ready(run: string) {
	for (let i = 0; i < 8; i++) {
		const response = await fetch('https://pb-mac.novaylo.com/pf-' + run + '/v1/device/bind', {
			method: 'POST',
			body: '{}',
			redirect: 'error',
			signal: AbortSignal.timeout(5000)
		});
		if (
			response.status === 403 &&
			response.headers.get('x-profile-test') === 'signature-required'
		) {
			console.log('TEST route active and unsigned traffic denied');
			return;
		}
		await delay(900);
	}
	throw Error('Tunnel did not become ready');
}

function listener(port: number, prefix: string, key: Proof) {
	return createServer((req, res) => {
		try {
			const path = checked(req, prefix, key);
			if (typeof key === 'function' && !req.headers['x-harness-test']) {
				res.writeHead(403, { 'X-Profile-Test': 'signature-required', 'cache-control': 'no-store' });
				res.end();
				return;
			}
			void forward(req, res, { port, path, key }).catch((error) => {
				if (typeof key === 'function')
					console.log('Route failed', path, error instanceof Error ? error.name : 'unknown');
				res.writeHead(502);
				res.end();
			});
		} catch {
			res.writeHead(403);
			res.end();
		}
	});
}
export async function route(port: number, prefix: string, key: Proof) {
	const server = listener(port, prefix, key);
	server.listen(0, '127.0.0.1');
	await once(server, 'listening');
	const local = server.address();
	if (!local || typeof local === 'string') throw Error('Relay unavailable');
	const remote = randomInt(21000, 59000);
	const ssh = spawn(
		'/usr/bin/ssh',
		[
			'-F',
			join(homedir(), '.colima/_lima/colima-harness-protected/ssh.config'),
			'-o',
			'BatchMode=yes',
			'-o',
			'ExitOnForwardFailure=yes',
			'-o',
			'ControlMaster=no',
			'-o',
			'ControlPath=none',
			'-R',
			'127.0.0.1:' + remote + ':127.0.0.1:' + local.port,
			'-N',
			'lima-colima-harness-protected'
		],
		{ stdio: 'ignore', env: { HOME: homedir(), PATH: '/usr/bin:/bin' } }
	);
	const closed = once(ssh, 'close');
	await delay(900);
	if (ssh.exitCode !== null) {
		server.close();
		throw Error('Private guest forwarding unavailable');
	}
	return {
		port: remote,
		async close() {
			ssh.kill();
			server.close();
			server.closeAllConnections();
			await closed;
		}
	};
}
