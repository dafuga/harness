import { randomBytes } from 'node:crypto';
import { generateKeyPair, exportPKCS8, exportSPKI } from 'jose';
import type { isolatedFlow } from './fixture';
import { chrome } from './disposable/chrome';
import { lease, worker as grantWorker } from './disposable/lease';
import { route, pins } from './disposable/route';
const hub = 'https://dafuga-harness.pages.dev';
const worker = 'https://harness-tracker-hub-duet-test.danielfugere28.workers.dev';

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
	const broker = 'https://pb-mac.novaylo.com';
	await request(broker + '/', {}, 404);
	for (const path of ['/v1/device/bind', '/v1/device/challenge', '/v1/private-browser/offer']) {
		await request(broker + path, empty, 400);
	}
}

async function grant(path: string, body: string) {
	if (path !== 'request' && path !== 'status') throw Error('Phone traffic must use native HTTPS');
	return request(
		grantWorker + '/api/cloud-grants/' + path,
		{ method: 'POST', headers: { 'content-type': 'application/json' }, body },
		path === 'request' ? 201 : 200
	);
}

function cleanup(clean: Array<() => Promise<unknown>>) {
	async function close() {
		let failed = false;
		for (const step of clean.reverse()) {
			try {
				await step();
			} catch {
				failed = true;
			}
		}
		if (failed) throw Error('Inspect disposable TEST lane cleanup');
	}
	return close;
}

export async function deployedFlow(
	root?: string
): Promise<Awaited<ReturnType<typeof isolatedFlow>>> {
	if (!root || process.env.HARNESS_PROTECTED_LIVE !== '1')
		throw Error('Missing isolated TEST run directory');
	const { brokerAt } = await import('./fixture');
	const keys = await generateKeyPair('ES256', { extractable: true });
	const browser = chrome(root);
	const clean: Array<() => Promise<unknown>> = [];
	const close = cleanup(clean);
	try {
		const { pin, broker, agent } = await brokerAt(
			root,
			await exportSPKI(keys.publicKey),
			browser.container
		);
		clean.push(browser.dispose, () => broker.close());
		const prefix = '/pf-' + randomBytes(16).toString('hex');
		const key = randomBytes(32).toString('hex');
		const tunnel = await route(broker.phonePort!, prefix, key);
		clean.push(tunnel.close);
		const active = await lease(tunnel.port, prefix, key, await exportPKCS8(keys.privateKey));
		clean.push(active.finish);
		return {
			pin,
			session: { credential: active.credential, network: 'cloudflare' },
			post: grant,
			close,
			async agent(path) {
				const result = await agent(path);
				if (path === '/open') active.publish(pins(root));
				if (
					path === '/status' &&
					'profile' in result[1] &&
					(result[1].profile as { phase: string }).phase === 'unlocked'
				) {
					await browser.running();
					console.info('TEST Chrome running');
				}
				return result;
			}
		};
	} catch (error) {
		await close();
		throw error;
	}
}
