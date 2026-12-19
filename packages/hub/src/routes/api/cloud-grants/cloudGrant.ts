import { VaultServerFactory } from '../../../lib/factories/VaultServerFactory';
import type { D1Database } from '@cloudflare/workers-types';
import type { GrantRow, GrantEnv } from './cloudGrant.types';
import { fromBase64Url, toBase64Url } from '../sync/syncBase64';
import { readSyncJson, syncJson, syncProblem } from '../sync/syncHttp';

const encoder = new TextEncoder();
const refused = () => syncProblem(403, 'refused');
const token = () => toBase64Url(crypto.getRandomValues(new Uint8Array(32)));
const invalid = () => syncProblem(400, 'invalid-input');

async function hash(value: string) {
	return toBase64Url(new Uint8Array(await crypto.subtle.digest('SHA-256', encoder.encode(value))));
}

async function start(db: D1Database, body: Record<string, unknown>, now: number) {
	const publicKey = body.publicKey;
	if (typeof publicKey !== 'string' || publicKey.length !== 87) return invalid();
	try {
		await importRecipient(publicKey);
	} catch {
		return invalid();
	}
	const id = crypto.randomUUID();
	const code = String(crypto.getRandomValues(new Uint32Array(1))[0] % 1000000).padStart(6, '0');
	const pollToken = token();
	const pairUntil = now + 300000;
	const expiresAt = now + 86400000;
	await db
		.prepare(
			'DELETE FROM cloud_grants WHERE expires_at<=? OR (pair_until<=? AND redeemed_at IS NULL)'
		)
		.bind(now, now)
		.run();
	const result = await db
		.prepare(
			`INSERT INTO cloud_grants(id,code,public_key,poll_hash,pair_until,expires_at)
 SELECT ?,?,?,?,?,? WHERE (SELECT count(*) FROM cloud_grants WHERE pair_until>?)<100
 AND NOT EXISTS (SELECT 1 FROM cloud_grants WHERE code=? AND pair_until>?) RETURNING id`
		)
		.bind(id, code, publicKey, await hash(pollToken), pairUntil, expiresAt, now, code, now)
		.first();
	return result
		? syncJson({ id, code, pollToken, pairUntil, expiresAt }, 201)
		: syncProblem(429, 'busy');
}

function importRecipient(value: string) {
	const bytes = fromBase64Url(value);
	if (bytes?.length !== 65) throw new Error('invalid key');
	return crypto.subtle.importKey(
		'raw',
		new Uint8Array(bytes),
		{ name: 'ECDH', namedCurve: 'P-256' },
		false,
		[]
	);
}

async function seal(row: GrantRow, env: GrantEnv) {
	const keys = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, false, [
		'deriveKey'
	]);
	const publicKey = toBase64Url(
		new Uint8Array(await crypto.subtle.exportKey('raw', keys.publicKey))
	);
	const key = await crypto.subtle.deriveKey(
		{ name: 'ECDH', public: await importRecipient(row.public_key) },
		keys.privateKey,
		{ name: 'AES-GCM', length: 256 },
		false,
		['encrypt']
	);
	const seed = await crypto.subtle.importKey(
		'raw',
		encoder.encode(env.CLOUD_GRANT_SEED),
		{ name: 'HMAC', hash: 'SHA-256' },
		false,
		['sign']
	);
	const mac = await crypto.subtle.sign('HMAC', seed, encoder.encode('claude-cloud:' + row.id));
	const secret = Array.from(new Uint8Array(mac), (b) => b.toString(16).padStart(2, '0')).join('');
	const iv = crypto.getRandomValues(new Uint8Array(12));
	const payload = {
		secret,
		expiresAt: row.expires_at,
		access: env.CLOUD_ACCESS_JSON ? JSON.parse(env.CLOUD_ACCESS_JSON) : undefined
	};
	const data = await crypto.subtle.encrypt(
		{ name: 'AES-GCM', iv, additionalData: encoder.encode(row.id) },
		key,
		encoder.encode(JSON.stringify(payload))
	);
	return { publicKey, iv: toBase64Url(iv), data: toBase64Url(new Uint8Array(data)) };
}

async function poll(db: D1Database, body: Record<string, unknown>, env: GrantEnv) {
	if (typeof body.id !== 'string' || typeof body.pollToken !== 'string') return invalid();
	const digest = await hash(body.pollToken);
	const now = Date.now();
	const row = await db
		.prepare(
			`UPDATE cloud_grants SET redeemed_at=?,poll_hash=NULL
 WHERE id=? AND poll_hash=? AND pair_until>? AND expires_at>? AND approved_at IS NOT NULL
 AND revoked_at IS NULL AND denied_at IS NULL AND redeemed_at IS NULL RETURNING *`
		)
		.bind(now, body.id, digest, now, now)
		.first<GrantRow>();
	if (row) return redeem(row, env);
	const pending = await db
		.prepare('SELECT * FROM cloud_grants WHERE id=? AND poll_hash=?')
		.bind(body.id, digest)
		.first<GrantRow>();
	if (!pending || pending.revoked_at !== null) return refused();
	if (pending.pair_until <= Date.now() || pending.expires_at <= Date.now())
		return syncJson({ status: 'expired' }, 410);
	return syncJson({ status: pending.denied_at !== null ? 'denied' : 'pending' });
}

async function redeem(row: GrantRow, env: GrantEnv) {
	const sealed = await seal(row, env);
	const completed = Date.now();
	if (row.expires_at <= completed || row.pair_until <= completed) return refused();
	return syncJson({ status: 'approved', sealed });
}

export async function cloudGrant(request: Request, action: string, db: D1Database, env: GrantEnv) {
	if (new URL(request.url).search || request.method !== 'POST') return invalid();
	const value = await readSyncJson(request, 4096);
	if (!value || typeof value !== 'object' || Array.isArray(value)) return invalid();
	const body = value as Record<string, unknown>;
	if (action === 'request') return start(db, body, Date.now());
	if (action === 'status') return poll(db, body, env);
	return VaultServerFactory(db, action, body, {
		HARNESS_CLOUD_PHONE_KEY: env.HARNESS_CLOUD_PHONE_KEY,
		HARNESS_CLOUD_DEVICE_KEY: env.HARNESS_CLOUD_DEVICE_KEY
	});
}
