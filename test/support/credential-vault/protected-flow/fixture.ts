import type { ProtectedBrowserContainer } from '../../../../src/services/execution-runtimes/PrivateBrowserUnlockService.types';
import { randomBytes } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync, type SQLInputValue } from 'node:sqlite';
import { exportPKCS8, exportSPKI, generateKeyPair } from 'jose';
import {
	ada,
	authFixture,
	browserGrant,
	ORIGIN
} from '../../../../packages/hub/test/support/authFixture';
import { RequestSessionService } from '../../../../packages/hub/src/lib/verification-evidence/server/auth/request-session-service/RequestSessionService';
import { relay } from '../../../../packages/hub/src/routes/(accounts-access)/api/protected-browser/relay';
import { cloudGrant } from '../../../../packages/hub/src/routes/api/cloud-grants/cloudGrant';
import type { GrantEnv } from '../../../../packages/hub/src/routes/api/cloud-grants/cloudGrant.types';
import { VaultExecutorKeyRepository } from '../../../../src/repositories/accounts-access/VaultExecutorKeyRepository';
import { serveCredentialBroker } from '../../../../src/workflows/accounts-access/serveCredentialBroker';
import { protectedProfileContainer } from '../../protectedProfileContainer';
import { agentRequest } from './disposable/agent';
import { releaseHoldIn } from '../../releasedHold';

const origin = 'https://pb-mac.novaylo.com';
const worker = 'https://harness-tracker-hub-duet-test.danielfugere28.workers.dev';
const deviceId = 'harness-iphone';

function cloudStore(root: string) {
	const db = new DatabaseSync(':memory:');
	db.exec(readFileSync('packages/hub/db/migrations/0011-cloud-grants.sql', 'utf8'));
	const store = {
		prepare: (sql: string) => ({
			bind: (...args: SQLInputValue[]) => ({
				first: async () => db.prepare(sql).get(...args) ?? null,
				all: async () => ({ results: db.prepare(sql).all(...args) }),
				run: async () => db.prepare(sql).run(...args)
			})
		})
	} as unknown as GrantEnv['CLOUD_GRANTS'];
	const seed = randomBytes(32).toString('hex');
	return {
		close: () => db.close(),
		send: (request: Request) => {
			const { signingKey, decisionKey } = JSON.parse(
				readFileSync(join(root, 'private-phone.json'), 'utf8')
			);
			if (!signingKey || !decisionKey || signingKey === decisionKey)
				throw Error('Missing TEST keys');
			return cloudGrant(request, new URL(request.url).pathname.split('/').at(-1)!, store, {
				CLOUD_GRANTS: store,
				CLOUD_GRANT_SEED: seed,
				HARNESS_CLOUD_DEVICE_KEY: signingKey,
				HARNESS_CLOUD_PHONE_KEY: decisionKey
			});
		}
	};
}

export async function brokerAt(state: string, publicKey: string, live?: ProtectedBrowserContainer) {
	const trust = join(state, 'trust.json');
	writeFileSync(trust, '{"devices":[]}');
	const pin = new VaultExecutorKeyRepository(state).create();
	const container =
		live ?? protectedProfileContainer(state, origin, 'harness-browser-google-slack').container;
	const socketPath = join(state, 'agent.sock');
	const agentUid = process.getuid?.() === 65534 ? 65533 : 65534;
	const prior = process.env.HARNESS_BROWSER_ASSERTION_PUBLIC_KEY;
	process.env.HARNESS_BROWSER_ASSERTION_PUBLIC_KEY = publicKey;
	try {
		releaseHoldIn(state);
		const broker = await serveCredentialBroker({
			socket: join(state, 'broker', 'broker.sock'),
			state,
			trust,
			origin,
			privateBrowserExecutor: {
				phonePort: 0,
				container,
				phoneSignIn: { subject: ada.id.slice('google-'.length) },
				cleanup: {
					revokeInput: async () => undefined,
					disposeForm: async () => undefined,
					verifyResult: async () => true
				},
				agent: {
					socketPath,
					agentUid,
					peerUid: () => agentUid,
					deviceId,
					reviewedRead: async () => 'fixture'
				},
				reviewedField: () => undefined,
				submitField: async () => undefined
			}
		});
		return {
			pin,
			broker,
			agent: (path: string) => agentRequest(socketPath, path, path === '/status' ? 'GET' : 'POST')
		};
	} finally {
		if (prior === undefined) delete process.env.HARNESS_BROWSER_ASSERTION_PUBLIC_KEY;
		else process.env.HARNESS_BROWSER_ASSERTION_PUBLIC_KEY = prior;
	}
}

export async function isolatedFlow(root: string) {
	const { sessions } = authFixture();
	const resolver = new RequestSessionService({ sessions, origin: ORIGIN });
	const { credential } = await sessions.issue({ ...browserGrant(), kind: 'native' });
	const keys = await generateKeyPair('ES256', { extractable: true });
	const settings = {
		HARNESS_TRACKER_OVERVIEW_OWNER_ACTOR_ID: ada.id,
		BROWSER_ACCESS_ID: 'fixture',
		BROWSER_ACCESS_SECRET: 'fixture',
		BROWSER_CLOUD_TEST: 'enabled',
		BROWSER_SIGNING_KEY: await exportPKCS8(keys.privateKey)
	};
	const cloud = cloudStore(root);
	const { pin, broker, agent } = await brokerAt(root, await exportSPKI(keys.publicKey));
	const forward = forwarding(cloud, broker.phonePort!);
	return {
		session: { credential, network: 'fixture' },
		pin,
		agent,
		async post(path: string, body: string) {
			if (path === 'request' || path === 'status')
				return cloud.send(
					new Request(worker + '/api/cloud-grants/' + path, {
						method: 'POST',
						body,
						headers: { 'content-type': 'application/json' }
					})
				);
			const request = new Request(
				ORIGIN + '/api/protected-browser?path=' + encodeURIComponent(path),
				{
					method: 'POST',
					body,
					headers: { authorization: 'Bearer ' + credential, 'content-type': 'application/json' }
				}
			);
			return relay(request, await resolver.resolve(request), settings, forward);
		},
		async close() {
			try {
				await broker.close();
			} finally {
				cloud.close();
			}
		}
	};
}

function forwarding(cloud: ReturnType<typeof cloudStore>, port: number) {
	return async function forward(url: string, init: RequestInit) {
		if (init.redirect !== 'manual') throw Error('Workers redirect mode');
		if (url.startsWith(worker + '/api/cloud-grants/')) return cloud.send(new Request(url, init));
		if (
			!url.startsWith(origin + '/v1/') ||
			new Headers(init.headers).get('CF-Access-Client-Id') !== 'fixture'
		)
			throw Error('Unexpected destination');
		return fetch('http://127.0.0.1:' + port + new URL(url).pathname, init);
	};
}
