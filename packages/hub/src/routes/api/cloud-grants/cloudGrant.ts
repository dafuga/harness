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

async function signed(key: string, signature: unknown, fields: unknown[]) {
	if (typeof signature !== 'string') return false;
	const bytes = fromBase64Url(key);
	const proof = fromBase64Url(signature);
	if (!bytes || proof?.length !== 64) return false;
	const device = await crypto.subtle.importKey(
		'raw',
		new Uint8Array(bytes),
		{ name: 'ECDSA', namedCurve: 'P-256' },
		false,
		['verify']
	);
	const message = encoder.encode(JSON.stringify(['cloud-grants-v1', ...fields]));
	return crypto.subtle.verify(
		{ name: 'ECDSA', hash: 'SHA-256' },
		device,
		new Uint8Array(proof),
		message
	);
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

async function poll(db: D1Database, body: Record<string, unknown>, now: number, env: GrantEnv) {
	if (typeof body.id !== 'string' || typeof body.pollToken !== 'string') return invalid();
	const digest = await hash(body.pollToken);
	const row = await db
		.prepare(
			`UPDATE cloud_grants SET redeemed_at=?,poll_hash=NULL
 WHERE id=? AND poll_hash=? AND pair_until>? AND expires_at>? AND approved_at IS NOT NULL
 AND revoked_at IS NULL AND denied_at IS NULL AND redeemed_at IS NULL RETURNING *`
		)
		.bind(now, body.id, digest, now, now)
		.first<GrantRow>();
	if (row) return syncJson({ status: 'approved', sealed: await seal(row, env) });
	const pending = await db
		.prepare('SELECT * FROM cloud_grants WHERE id=? AND poll_hash=?')
		.bind(body.id, digest)
		.first<GrantRow>();
	if (!pending || pending.revoked_at !== null) return refused();
	if (pending.pair_until <= now) return syncJson({ status: 'expired' }, 410);
	return syncJson({ status: pending.denied_at !== null ? 'denied' : 'pending' });
}

async function list(db: D1Database, body: Record<string, unknown>, key: string, now: number) {
	const { timestamp, signature } = body;
	if (
		typeof timestamp !== 'number' ||
		!Number.isSafeInteger(timestamp) ||
		Math.abs(now - timestamp) > 60000 ||
		!(await signed(key, signature, ['list', timestamp]))
	)
		return refused();
	const { results } = await db
		.prepare(
			`SELECT id,code,'claude-cloud' AS node,expires_at AS expiresAt,pair_until AS pairUntil,
 CASE WHEN approved_at IS NULL THEN 'pending' ELSE 'approved' END AS status
 FROM cloud_grants WHERE denied_at IS NULL AND revoked_at IS NULL AND expires_at>? AND (pair_until>? OR redeemed_at IS NOT NULL) ORDER BY pair_until DESC`
		)
		.bind(now, now)
		.all();
	return syncJson({ requests: results });
}

async function decide(db: D1Database, action: string, body: Record<string, unknown>, key: string) {
	const { id, signature, code, expiresAt } = body;
	if (typeof id !== 'string') return invalid();
	if (action === 'revoke') return revoke(db, key, id, signature);
	if (action !== 'approve' && action !== 'deny') return invalid();
	if (
		typeof code !== 'string' ||
		typeof expiresAt !== 'number' ||
		!(await signed(key, signature, [action, id, code, expiresAt]))
	)
		return refused();
	const column = action === 'approve' ? 'approved_at' : 'denied_at';
	const now = Date.now();
	const row = await db
		.prepare(
			`UPDATE OR IGNORE cloud_grants SET ${column}=? WHERE id=? AND code=? AND expires_at=? AND pair_until>? AND approved_at IS NULL AND denied_at IS NULL AND revoked_at IS NULL RETURNING id`
		)
		.bind(now, id, code, expiresAt, now)
		.first();
	return row ? syncJson({ ok: true }) : refused();
}

export async function cloudGrant(request: Request, action: string, db: D1Database, env: GrantEnv) {
	if (new URL(request.url).search || request.method !== 'POST') return invalid();
	const value = await readSyncJson(request, 4096);
	if (!value || typeof value !== 'object' || Array.isArray(value)) return invalid();
	const body = value as Record<string, unknown>;
	if (action === 'request') return start(db, body, Date.now());
	if (action === 'status') return poll(db, body, Date.now(), env);
	if (action === 'list') return list(db, body, env.HARNESS_CLOUD_DEVICE_KEY, Date.now());
	return decide(db, action, body, env.HARNESS_CLOUD_PHONE_KEY);
}

async function revoke(db: D1Database, key: string, id: string, signature: unknown) {
	const action = 'revoke';
	if (!(await signed(key, signature, [action, id]))) return refused();
	const result = await db
		.prepare(
			'UPDATE cloud_grants SET revoked_at=? WHERE id=? AND approved_at IS NOT NULL AND revoked_at IS NULL RETURNING id'
		)
		.bind(Date.now(), id)
		.first();
	return result ? syncJson({ ok: true }) : refused();
}
