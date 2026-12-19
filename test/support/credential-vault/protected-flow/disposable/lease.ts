import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { createInterface } from 'node:readline';
import { build } from 'esbuild';
import { createECDH, randomBytes } from 'node:crypto';
import { setTimeout as delay } from 'node:timers/promises';
import { SessionRepository } from '../../../../../packages/hub/src/repositories/projects-sessions/SessionRepository';
import { authSecrets } from '../../../../../packages/hub/src/lib/verification-evidence/server/auth/authSecrets';
import { memoryAuthStore } from '../../../../../packages/hub/test/support/memoryAuthStore';
import { browserGrant, ada } from '../../../../../packages/hub/test/support/authFixture';

const dir = 'test/support/credential-vault/protected-flow/disposable';
export const hub = 'https://pf-jtyqcq-4657.danielfugere28.workers.dev';
export const worker = 'https://pf-grants-jtyqcq.danielfugere28.workers.dev';

async function native() {
	const salt = randomBytes(32).toString('hex');
	const sessions = new SessionRepository({
		store: memoryAuthStore().sessions,
		secrets: authSecrets(salt),
		now: Date.now
	});
	const { record, credential } = await sessions.issue({ ...browserGrant(), kind: 'native' });
	record.expiresAt = Date.now() + 600000;
	return {
		credential,
		bindings: {
			TEST_PEPPER: salt,
			TEST_SESSION_RECORD: JSON.stringify(record),
			HARNESS_TRACKER_OVERVIEW_OWNER_ACTOR_ID: ada.id,
			BROWSER_CLOUD_TEST: 'enabled'
		}
	};
}

function jsonResponse(reply: Response | null) {
	return reply?.headers.get('content-type')?.startsWith('application/json');
}

async function ready(credential: string) {
	for (let i = 0; i < 24; i++) {
		const reply = await fetch(hub + '/api/auth/status', {
			headers: { authorization: 'Bearer ' + credential },
			redirect: 'manual',
			signal: AbortSignal.timeout(5000)
		}).catch(() => null);
		if (reply?.ok && jsonResponse(reply)) {
			const { actor } = await reply.json();
			if (actor?.id !== ada.id || actor.emailVerified !== true)
				throw Error('Unexpected TEST identity');
			const probe = await fetch(hub + '/api/protected-browser?path=/v1/device/bind', {
				method: 'POST',
				redirect: 'manual',
				headers: { authorization: 'Bearer ' + credential, 'content-type': 'application/json' },
				body: '{}',
				signal: AbortSignal.timeout(10000)
			});
			if (probe.status === 400 && jsonResponse(probe)) return;
		}
		await delay(2000);
	}
	throw Error('TEST Hub or broker did not become reachable');
}

async function bundle(name: string) {
	const bundle = await build({
		entryPoints: [dir + '/' + name + '.ts'],
		bundle: true,
		platform: 'browser',
		format: 'esm',
		write: false
	});
	return bundle.outputFiles[0].text;
}

export async function lease(port: number, prefix: string, key: string, pem: string) {
	const { credential, bindings } = await native();
	const source = await bundle('hub');
	const grants = await bundle('grants');
	const temporary = () => createECDH('prime256v1').generateKeys().toString('base64url');
	const cmd =
		'set +x; set -a; . ~/.config/cloudflare/cloudflare.env 2>/dev/null || exit 1; set +a; export CLOUDFLARE_ACCOUNT_ID=4fb6407a1de37e7bc90c5b1254f95dfe; exec python3 -I "$1"';
	const child = spawn('/bin/zsh', ['-f', '-c', cmd, 'test', dir + '/resources.py'], {
		stdio: ['pipe', 'pipe', 'ignore']
	});
	const closed = once(child, 'close');
	const lines = createInterface({ input: child.stdout });
	const stream = lines[Symbol.asyncIterator]();
	const finish = async () => {
		child.stdin.end();
		const [code] = await closed;
		if (code !== 0) throw Error('Check isolated Cloudflare resource cleanup');
	};
	child.stdin.on('error', () => undefined);
	child.stdin.write(
		JSON.stringify({
			port,
			prefix,
			source,
			grants,
			initial: { signingKey: temporary(), decisionKey: temporary() },
			bindings: { ...bindings, BROWSER_SIGNING_KEY: pem, TEST_ROUTE_KEY: key }
		}) + '\n'
	);
	const status = await stream.next();
	if (status.value !== 'ready') {
		child.stdin.end();
		await closed;
		throw Error('TEST provisioning: ' + String(status.value).slice(0, 90));
	}
	try {
		await ready(credential);
		return {
			credential,
			finish,
			publish: (keys: object) => child.stdin.write(JSON.stringify(keys) + '\n')
		};
	} catch (error) {
		await finish();
		throw error;
	}
}
