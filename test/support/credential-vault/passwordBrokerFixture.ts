import {
	createDecipheriv,
	createHash,
	diffieHellman,
	generateKeyPairSync,
	hkdfSync,
	randomBytes
} from 'node:crypto';
import { writeFileSync } from 'node:fs';
import { createServer, type IncomingMessage, type Server } from 'node:http';
import { join } from 'node:path';
import type { VaultAddBox } from '../../../src/adapters/accounts-access/VaultPasswordBrokerAdapter.types';
import { VaultSealAdapter } from '../../../src/adapters/accounts-access/VaultSealAdapter';
import { FakePhone, randomNonce } from './phone';

export function openVaultAddBox(
	privateKey: ReturnType<typeof generateKeyPairSync>['privateKey'],
	aadFields: string[],
	box: VaultAddBox
): unknown {
	const seal = new VaultSealAdapter();
	const shared = diffieHellman({ privateKey, publicKey: seal.signingKey(box.senderPublicKey) });
	const key = Buffer.from(
		hkdfSync(
			'sha256',
			shared,
			Buffer.from(box.salt, 'base64url'),
			'credential-broker/vault-add/v1',
			32
		)
	);
	const combined = Buffer.from(box.ciphertext, 'base64url');
	const decipher = createDecipheriv('chacha20-poly1305', key, Buffer.alloc(12), {
		authTagLength: 16
	});
	decipher.setAAD(Buffer.from(aadFields.join('\n'), 'ascii'), {
		plaintextLength: combined.length - 16
	});
	decipher.setAuthTag(combined.subarray(-16));
	return JSON.parse(
		Buffer.concat([decipher.update(combined.subarray(0, -16)), decipher.final()]).toString('utf8')
	);
}

export async function startFakeBroker(
	socketPath: string,
	handler: (path: string, body: Record<string, unknown>) => { status?: number; json: unknown }
): Promise<() => Promise<void>> {
	const read = async (req: IncomingMessage) => {
		const chunks: Buffer[] = [];
		for await (const chunk of req) chunks.push(Buffer.from(chunk));
		return JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}') as Record<string, unknown>;
	};
	const server: Server = createServer((req, res) => {
		void read(req).then((body) => {
			const reply = handler(req.url ?? '', body);
			res.writeHead(reply.status ?? 200, { 'Content-Type': 'application/json' });
			res.end(JSON.stringify(reply.json));
		});
	});
	await new Promise<void>((resolve) => server.listen(socketPath, resolve));
	return () => new Promise((resolve) => server.close(() => resolve()));
}

export async function createBrokerFixture(dir: string) {
	const phone = new FakePhone('test-iphone-1');
	const origin = 'https://cb-mac.example.test';
	const importPair = generateKeyPairSync('ec', { namedCurve: 'prime256v1' });
	const jwk = importPair.publicKey.export({ format: 'jwk' });
	const importKey = Buffer.concat([
		Buffer.from([4]),
		Buffer.from(jwk.x ?? '', 'base64url'),
		Buffer.from(jwk.y ?? '', 'base64url')
	]).toString('base64url');
	const importFp = createHash('sha256').update(Buffer.from(importKey, 'base64url')).digest('hex');
	const devicesFile = join(dir, 'devices.json');
	writeFileSync(
		devicesFile,
		JSON.stringify({
			devices: [{ id: phone.deviceId, role: 'approver', signingKey: phone.signingKey }]
		})
	);
	const addId = randomBytes(16).toString('hex');
	const reqId = randomBytes(16).toString('hex');
	const expiresAt = Date.now() + 60_000;
	const staged: { preview?: VaultAddBox; sealed?: VaultAddBox } = {};
	const socketPath = join(dir, 'broker.sock');
	const close = await startFakeBroker(
		socketPath,
		buildHandler({ phone, origin, importKey, addId, reqId, expiresAt, staged })
	);
	return {
		phone,
		origin,
		importPair,
		importFp,
		devicesFile,
		addId,
		reqId,
		expiresAt,
		staged,
		socketPath,
		close
	};
}

function sealApproval(
	state: { phone: FakePhone; origin: string; reqId: string; expiresAt: number },
	runnerPub: string
) {
	const plain = Buffer.from(
		JSON.stringify({ username: 'nudge@example.test', password: 'Stored-Secret!9876' })
	);
	const sealed = new VaultSealAdapter().seal(runnerPub, state.reqId, plain);
	return state.phone.prove(state.origin, '/v1/device/decision', randomNonce(), {
		requestId: state.reqId,
		decision: 'approve',
		expiresAt: state.expiresAt,
		sealed
	});
}

function buildHandler(state: {
	phone: FakePhone;
	origin: string;
	importKey: string;
	addId: string;
	reqId: string;
	expiresAt: number;
	staged: { preview?: VaultAddBox; sealed?: VaultAddBox };
}) {
	let runnerPub = '';
	const token = () => randomBytes(32).toString('base64url');
	return (path: string, body: Record<string, unknown>) => {
		if (path === '/v1/session/vault-add/recipient') {
			const payload = { vaultAddImportKey: state.importKey, validUntil: Date.now() + 120_000 };
			return {
				json: {
					proof: state.phone.prove(state.origin, '/v1/device/requests', randomNonce(), payload)
				}
			};
		}
		if (path === '/v1/session/vault-add/start') {
			return {
				status: 201,
				json: { addId: state.addId, receipt: token(), expiresAt: state.expiresAt }
			};
		}
		if (path === '/v1/session/vault-add/stage') {
			state.staged.preview = body.preview as VaultAddBox;
			state.staged.sealed = body.sealed as VaultAddBox;
			return { json: { ok: true } };
		}
		if (path === '/v1/session/vault-add/status') return { json: { status: 'stored' } };
		if (path.endsWith('/cancel')) return { json: { ok: true } };
		if (path === '/v1/session/request') {
			runnerPub = String(body.sessionPublicKey);
			return {
				status: 201,
				json: { requestId: state.reqId, receipt: token(), expiresAt: state.expiresAt }
			};
		}
		if (path === '/v1/session/status') return { json: { status: 'approved' } };
		if (path === '/v1/session/claim') return { json: { approval: sealApproval(state, runnerPub) } };
		return { status: 404, json: { error: 'Not found' } };
	};
}
