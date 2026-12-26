import { execFileSync, spawn } from 'node:child_process';
import { createECDH } from 'node:crypto';
import { once } from 'node:events';
import { readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import type { Fixture } from './runner.types';

export function compile(root: string, pin: string) {
	if (!/^[a-zA-Z0-9_-]{87}$/u.test(pin)) throw Error('Invalid disposable executor pin');
	const plist = join(root, 'Info.plist');
	writeFileSync(
		plist,
		`<plist version="1.0"><dict><key>HarnessPrimaryBrowserPublicKey</key><string>${pin}</string><key>HarnessCloudGrantTestHost</key><string>harness-tracker-hub-duet-test.danielfugere28.workers.dev</string></dict></plist>`
	);
	const app = 'packages/desktop/ios/App/App';
	const vault = app + '/Vault';
	const core = vault + '/Core';
	const output = join(root, 'phone');
	execFileSync(
		'xcrun',
		[
			'swiftc',
			'-whole-module-optimization',
			'-Onone',
			...['-sectcreate', '__TEXT', '__info_plist', plist].flatMap((arg) => ['-Xlinker', arg]),
			...[
				'RemoteCoding',
				'RemoteCrypto',
				'RemoteModels',
				'RemotePairing',
				'RemotePairingMaterial',
				'RemotePolicy',
				'RemoteRelayClient'
			].map((name) => app + '/Remote/' + name + '.swift'),
			...readdirSync(app + '/Account')
				.filter((file) => /^HubAccount.*\.swift$/.test(file))
				.map((file) => join(app, 'Account', file)),
			'test/support/credential-vault/protected-flow/TestAccount.swift',
			vault + '/VaultApprovalRequest.swift',
			vault + '/VaultApprovalCrypto.swift',
			vault + '/VaultLegacyAdd.swift',
			...readdirSync(core)
				.filter((file) => file.endsWith('.swift'))
				.map((file) => join(core, file)),
			'test/support/credential-vault/protected-flow/ProtectedPhone.swift',
			'-o',
			output
		],
		{
			timeout: 180000,
			env: { PATH: process.env.PATH, HOME: process.env.HOME, TMPDIR: process.env.TMPDIR }
		}
	);
	return output;
}

async function json(reply: Response, status = 200) {
	if (
		reply.status !== status ||
		reply.redirected ||
		reply.headers.has('location') ||
		reply.headers.get('content-type')?.split(';')[0] !== 'application/json'
	)
		throw Error('Unexpected response ' + reply.status);
	return reply.json();
}

async function phase(flow: Fixture, wanted: string) {
	const [status, result] = await flow.agent('/status');
	if (
		status !== 200 ||
		!('profile' in result) ||
		(result.profile as { phase: string }).phase !== wanted
	)
		throw Error('Expected browser ' + wanted);
}

async function browserStep(flow: Fixture, path: string) {
	if (path === 'open') {
		await phase(flow, 'locked');
		if ((await flow.agent('/open'))[0] !== 202) throw Error('Missing unlock request');
		await phase(flow, 'waiting');
		return {};
	}
	if (path === 'check-and-lock') {
		await phase(flow, 'unlocked');
		if ((await flow.agent('/close'))[0] !== 200) throw Error('Save failed');
		await phase(flow, 'locked');
	}
	return {};
}

function redeemed(row: { status: string; sealed?: { data: string } }) {
	return row.status === 'approved' && !!row.sealed?.data;
}

async function requestCode(flow: Fixture) {
	const key = createECDH('prime256v1');
	const publicKey = key.generateKeys().toString('base64url');
	const row = await json(await flow.post('request', JSON.stringify({ publicKey })), 201);
	if (!/^\d{6}$/.test(row.code)) throw Error('Missing six digits');
	return row;
}

function steps(flow: Fixture) {
	let pair: { id: string; pollToken: string } | undefined;
	const order = [
		'session',
		'open',
		'browser-card',
		'check-and-lock',
		'cloud-request',
		'cloud-card',
		'redeem',
		'done'
	];
	const seen = new Set<string>();
	async function control(path: string) {
		if (order.shift() !== path) throw Error('Incorrect test order');
		if (path === 'session') return flow.session;
		if (['open', 'check-and-lock'].includes(path)) return browserStep(flow, path);
		if (path === 'cloud-request') {
			const row = await requestCode(flow);
			pair = { id: row.id, pollToken: row.pollToken };
			return { id: row.id, code: row.code };
		}
		if (path === 'redeem') {
			if (!pair) throw Error('No test request');
			const row = await json(await flow.post('status', JSON.stringify(pair)));
			if (!redeemed(row)) throw Error('Approval not redeemed');
		}
		return {};
	}
	return {
		async exchange(path: string, body: string) {
			if (path === 'assert' || path.startsWith('/v1/') || path.startsWith('/api/cloud-grants/')) {
				const result =
					flow.session.network === 'cloudflare' ? {} : await json(await flow.post(path, body));
				seen.add(path);
				return result;
			}
			return control(path);
		},
		complete: () =>
			order.length === 0 &&
			[
				'assert',
				'/v1/device/bind',
				'/v1/device/requests',
				'/v1/private-browser/offer',
				'/v1/private-browser/submit',
				'/api/cloud-grants/approve',
				'/api/cloud-grants/revoke'
			].every((path) => seen.has(path))
	};
}

export async function runPhone(binary: string, flow: Fixture) {
	const child = spawn(binary, [], { stdio: ['pipe', 'pipe', 'ignore'], env: {}, timeout: 210000 });
	const closed = once(child, 'close');
	const lines = createInterface({ input: child.stdout });
	const check = steps(flow);
	let step = 'start';
	try {
		for await (const raw of lines) {
			const { path, body } = JSON.parse(raw);
			if (typeof path !== 'string' || !/^[a-z0-9/-]+$/.test(path)) throw Error('Unknown step');
			step = path;
			const result = await check.exchange(path, Buffer.from(body, 'base64').toString());
			child.stdin.write(Buffer.from(JSON.stringify(result)).toString('base64') + '\n');
		}
		if ((await closed)[0] !== 0 || !check.complete()) throw Error('Missing receipt');
		await phase(flow, 'locked');
	} catch {
		throw Error('Protected phone check failed at ' + step);
	} finally {
		lines.close();
		child.stdin.end();
		if (child.exitCode === null && child.signalCode === null) child.kill();
		await closed;
	}
}
