import { spawn } from 'node:child_process';
import { createHash, createECDH, randomBytes } from 'node:crypto';
import { once } from 'node:events';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { setTimeout as wait } from 'node:timers/promises';
import { importSPKI, jwtVerify } from 'jose';
import { brokerAt } from '../fixture';
import { chrome } from '../disposable/chrome';
import { route, pins } from '../disposable/route';

const support = process.argv[2],
	work = process.argv[3];
const run = randomBytes(16).toString('hex');
const pem = readFileSync(join(support, 'hub-public.pem'), 'utf8');
const browser = chrome(work);
const display = readFileSync(join(support, 'display.py'), 'utf8');
type Broker = Awaited<ReturnType<typeof brokerAt>>;

async function provision(port: number, action: string, data: unknown = {}) {
	const script =
		'set +x;set -a;. ~/.config/cloudflare/cloudflare.env 2>/dev/null || exit 1; set +a;export CLOUDFLARE_ACCOUNT_ID=4fb6407a1de37e7bc90c5b1254f95dfe; exec python3 -I "$@"';
	const child = spawn(
		'/bin/bash',
		['-c', script, 'admin', join(support, 'provision.py'), action, run, String(port)],
		{ stdio: ['pipe', 'inherit', 'ignore'] }
	);
	child.stdin.end(JSON.stringify(data));
	if ((await once(child, 'close'))[0] !== 0) throw Error('Lease operation failed: ' + action);
	console.log('TEST scope', action);
}

async function grant(action: string, body: unknown) {
	const reply = await fetch(
		'https://harness-tracker-hub-duet-test.danielfugere28.workers.dev/api/cloud-grants/' + action,
		{
			method: 'POST',
			headers: { 'X-Harness-Profile-Test': run, 'content-type': 'application/json' },
			body: JSON.stringify(body),
			redirect: 'error',
			signal: AbortSignal.timeout(8000)
		}
	);
	if (!reply.ok) throw Error('Cloud ' + action + ' ' + reply.status);
	return reply.json();
}

async function phase(agent: Broker['agent'], expected: string) {
	const [status, state] = await agent('/status');
	if (
		status !== 200 ||
		!('profile' in state) ||
		(state.profile as { phase: string }).phase !== expected
	)
		throw Error('Expected ' + expected);
	console.log('Profile', expected);
}

function controls(agent: Broker['agent']) {
	const order = ['open', 'frame', 'takeover', 'navigate', 'input', 'lock', 'Browser locked'];
	let index = 0,
		previous = '';
	async function act(action: string) {
		if (order[index] !== action) throw Error('Out of order');
		let image;
		if (action === 'open') {
			await phase(agent, 'locked');
			if ((await agent('/open'))[0] !== 202) throw Error('Request failed');
			await phase(agent, 'waiting');
		} else {
			await phase(agent, 'unlocked');
			if (action === 'lock') {
				if ((await agent('/close'))[0] !== 200) throw Error('Save failed');
				await phase(agent, 'locked');
			} else {
				await browser.running();
				if (action === 'frame') await browser.display(display, 'serve');
				image = await browser.display(display, action);
				if (
					!image.startsWith('iVBOR') ||
					(['navigate', 'input'].includes(action) && image === previous)
				)
					throw Error('Missing Chrome pixels');
				previous = image;
			}
		}
		console.log('Verified', action);
		return { next: order[++index], image };
	}
	return { act, locked: () => index === 6 };
}

async function proof(control: ReturnType<typeof controls>) {
	const key = await importSPKI(pem, 'ES256');
	const seen = new Set<string>();
	return async (path: string, body: string, header: unknown) => {
		if (typeof header !== 'string') throw Error('Missing signature');
		const { payload } = await jwtVerify(header, key, {
			algorithms: ['ES256'],
			issuer: 'harness-profile-test',
			audience: run,
			maxTokenAge: '20s',
			clockTolerance: 3,
			requiredClaims: ['exp', 'jti']
		});
		if (
			!payload.jti ||
			seen.has(payload.jti) ||
			payload.path !== path ||
			payload.digest !== createHash('sha256').update(body).digest('base64url')
		)
			throw Error('Invalid proof');
		seen.add(payload.jti);
		if (path.startsWith('/control/'))
			return control.act(path.slice(9)).catch(() => {
				console.log('Control failed', path);
				throw Error('Control failed');
			});
		console.log('Signed broker route', path);
		return null;
	};
}

async function ready() {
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
		await wait(900);
	}
	throw Error('Tunnel did not become ready');
}
function lease(port: number, control: ReturnType<typeof controls>) {
	let active = false,
		paired = false,
		redeemed = false;
	let pair: { id: string; pollToken: string } | undefined;
	async function update() {
		if (!active && existsSync(join(work, 'docs'))) {
			const docs = readFileSync(join(work, 'docs'), 'utf8').trim();
			const file = join(docs, 'profile-verifier');
			if (!existsSync(file)) return;
			active = true;
			await provision(port, 'start', { verifier: readFileSync(file, 'utf8') });
			await ready();
			writeFileSync(join(docs, 'profile-ready'), 'ok');
		}
		if (active && !paired && existsSync(join(work, 'private-phone.json'))) {
			await provision(port, 'pins', pins(work));
			paired = true;
		}

		await poll();
	}
	async function poll() {
		if (paired && control.locked() && !pair) {
			const publicKey = createECDH('prime256v1').generateKeys().toString('base64url');
			const row = await grant('request', { publicKey });
			if (!/^\d{6}$/.test(row.code)) throw Error('Six digits absent');
			pair = { id: row.id, pollToken: row.pollToken };
			console.log('TEST six-digit request created');
		} else if (pair && !redeemed) {
			const row = await grant('status', pair);
			redeemed = row.status === 'approved' && !!row.sealed?.data;
			if (redeemed) console.log('TEST grant redeemed');
			await wait(500);
		}
	}
	return {
		update,
		passed: () => redeemed && control.locked(),
		finish: async () => {
			if (active) await provision(port, 'finish');
		}
	};
}

async function phone(pin: string, port: number, control: ReturnType<typeof controls>) {
	const child = spawn('/bin/bash', [join(support, 'phone.sh'), work], {
		env: { ...process.env, PROFILE_RUN: run, HARNESS_PRIMARY_BROWSER_PUBLIC_KEY: pin },
		stdio: 'inherit'
	});
	const closed = once(child, 'close');
	const session = lease(port, control);
	const stop = () => child.kill('SIGTERM');
	process.once('SIGTERM', stop);
	process.once('SIGINT', stop);
	try {
		while (child.exitCode === null && child.signalCode === null) {
			await wait(400);
			await session.update();
		}
		if ((await closed)[0] !== 0 || !session.passed()) throw Error('Incomplete Simulator checks');
	} finally {
		if (child.exitCode === null) stop();
		await closed;
		await session.finish();
	}
}

async function main() {
	const { broker, agent, pin } = await brokerAt(work, pem, browser.container);
	try {
		const control = controls(agent);
		const tunnel = await route(broker.phonePort!, '/pf-' + run, await proof(control));
		try {
			await phone(pin, tunnel.port, control);
		} finally {
			await tunnel.close();
		}
	} finally {
		try {
			await broker.close();
		} finally {
			await browser.dispose();
		}
	}
}
main()
	.then(() => console.log('PASS protected live'))
	.catch((error) => {
		console.error('Gate failed', String(error.message).slice(0, 95));
		process.exitCode = 1;
	});
