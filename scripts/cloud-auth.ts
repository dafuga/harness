// @harness-uid u_xojj3c74sr
import { spawn } from 'node:child_process';
import { mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { z } from 'zod';

const origin = 'https://dafuga-harness.pages.dev';
const leaseSchema = z.object({
	secret: z.string().regex(/^[0-9a-f]{64}$/),
	expiresAt: z.number().int(),
	access: z.object({ clientId: z.string(), clientSecret: z.string() }).optional()
});
const envelope = z.object({ publicKey: z.string(), iv: z.string(), data: z.string() });
async function post(action: string, body: unknown) {
	const response = await fetch(origin + '/api/cloud-grants/' + action, {
		method: 'POST',
		redirect: 'error',
		headers: { 'Content-Type': 'application/json' },
		body: JSON.stringify(body),
		signal: AbortSignal.timeout(10000)
	});
	if (!response.ok) throw new Error('Request refused or expired');
	return (await response.json()) as Record<string, unknown>;
}

export async function pair(display: (code: string) => void) {
	const keys = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, false, [
		'deriveKey'
	]);
	const publicKey = Buffer.from(await crypto.subtle.exportKey('raw', keys.publicKey)).toString(
		'base64url'
	);
	const { id, code, pollToken } = await post('request', { publicKey });
	if (
		typeof id !== 'string' ||
		typeof pollToken !== 'string' ||
		typeof code !== 'string' ||
		!/^\d{6}$/.test(code)
	)
		throw new Error('Invalid request');
	display(code);
	const deadline = Date.now() + 300000;
	while (Date.now() < deadline) {
		const { status, sealed } = await post('status', { id, pollToken });
		if (status === 'approved') return openGrant(envelope.parse(sealed), keys.privateKey, id);
		if (status !== 'pending') break;
		await sleep(3000);
	}
	throw new Error('Pairing ended');
}

async function openGrant(box: z.infer<typeof envelope>, privateKey: CryptoKey, id: string) {
	const point = await crypto.subtle.importKey(
		'raw',
		Buffer.from(box.publicKey, 'base64url'),
		{ name: 'ECDH', namedCurve: 'P-256' },
		false,
		[]
	);
	const key = await crypto.subtle.deriveKey(
		{ name: 'ECDH', public: point },
		privateKey,
		{ name: 'AES-GCM', length: 256 },
		false,
		['decrypt']
	);
	const data = await crypto.subtle.decrypt(
		{
			name: 'AES-GCM',
			iv: Buffer.from(box.iv, 'base64url'),
			additionalData: new TextEncoder().encode(id)
		},
		key,
		Buffer.from(box.data, 'base64url')
	);
	const lease = leaseSchema.parse(JSON.parse(new TextDecoder().decode(data)));
	if (lease.expiresAt <= Date.now() || lease.expiresAt > Date.now() + 86400000)
		throw new Error('Bad expiry');
	return lease;
}

export function configure(directory: string, lease: z.infer<typeof leaseSchema>) {
	function save(name: string, data: unknown) {
		const path = join(directory, name);
		writeFileSync(path, typeof data === 'string' ? data : JSON.stringify(data), {
			flag: 'wx',
			mode: 0o600
		});
		return path;
	}
	const node = {
		version: 1,
		node: 'claude-cloud',
		role: 'spoke',
		apiPort: 49301,
		database: save('journal.sqlite', '')
	};
	return save('tracker.json', {
		...node,
		legacyFenceFile: save('fence.json', {
			...node,
			checkpoint: 'cloud-grant',
			legacyAutostart: 'disabled'
		}),
		syncSecretFile: save('sync', lease.secret),
		hostEffects: { mode: 'held' },
		autolaunch: { enabled: false },
		upstream: {
			url: 'https://tracker-sync.novaylo.com',
			nodeScoped: true,
			accessFile: lease.access ? save('access.json', lease.access) : undefined
		}
	});
}

async function run(command: string, args: string[]) {
	const lease = await pair((code) => process.stderr.write('Compare on iPhone: ' + code + '\n'));
	const directory = realpathSync(mkdtempSync(join(tmpdir(), 'cloud-auth-')));
	const cleanup = () => rmSync(directory, { recursive: true, force: true });
	process.once('exit', cleanup);
	try {
		const config = configure(directory, lease);
		const { loadTrackerNodeConfig } =
			await import('../src/services/projects-sessions/tracker-node-service/trackerNodeConfig');
		const { TrackerNodeService } =
			await import('../src/services/projects-sessions/TrackerNodeService');
		const owner = await new TrackerNodeService().start(loadTrackerNodeConfig(config));
		try {
			return await worker(config, command, args, lease.expiresAt);
		} finally {
			await owner.close();
		}
	} finally {
		process.off('exit', cleanup);
		cleanup();
	}
}

async function worker(config: string, command: string, args: string[], expiry: number) {
	const child = spawn(command, args, {
		stdio: 'inherit',
		env: { ...process.env, HARNESS_TRACKER_CONFIG: config }
	});
	const stop = () => {
		child.kill('SIGTERM');
	};
	const signals = ['SIGINT', 'SIGTERM', 'SIGHUP'] as const;
	for (const signal of signals) process.once(signal, stop);
	const timer = setTimeout(stop, Math.max(0, expiry - Date.now()));
	try {
		return await new Promise<number>((resolve, reject) => {
			child.once('error', reject);
			child.once('exit', (code) => resolve(code ?? 1));
		});
	} finally {
		clearTimeout(timer);
		for (const signal of signals) process.off(signal, stop);
	}
}

if (import.meta.main) {
	const [separator, command, ...args] = process.argv.slice(2);
	if (separator !== '--' || !command) {
		console.error('Usage: bun scripts/cloud-auth.ts -- <command> [args...]');
		process.exitCode = 2;
	} else
		run(command, args)
			.then((code) => {
				process.exitCode = code;
			})
			.catch(() => {
				console.error('Cloud enrollment or spoke startup failed.');
				process.exitCode = 1;
			});
}
