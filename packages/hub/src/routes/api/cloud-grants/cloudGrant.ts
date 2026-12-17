import type { D1Database } from '@cloudflare/workers-types';
import type { GrantRow } from './cloudGrant.types';
import { fromBase64Url, toBase64Url } from '../sync/syncBase64';
import { readSyncJson, syncJson, syncProblem } from '../sync/syncHttp';

const repository = 'dafuga/harness';
const scope = ['tracker:read', 'tracker:update', 'pr:create'];
const encodedScope = JSON.stringify(scope);
const encoder = new TextEncoder();
const refused = () => syncProblem(403, 'refused');
const token = () => toBase64Url(crypto.getRandomValues(new Uint8Array(32)));
const invalid = () => syncProblem(400, 'invalid-input');

async function hash(value: string) {
	return toBase64Url(new Uint8Array(await crypto.subtle.digest('SHA-256', encoder.encode(value))));
}

function details(row: GrantRow) {
	return { id: row.id, repository, scope, expiresAt: row.expires_at, revokedAt: row.revoked_at };
}

async function start(db: D1Database, body: Record<string, unknown>, now: number) {
	const hours = body.hours === undefined ? 4 : body.hours;
	if (
		Object.keys(body).some((k) => k !== 'hours') ||
		typeof hours !== 'number' ||
		!Number.isInteger(hours) ||
		hours < 1 ||
		hours > 8
	)
		return invalid();
	const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
	const chars = Array.from(crypto.getRandomValues(new Uint8Array(8)), (b) => alphabet[b % 32]).join(
		''
	);
	const code = chars.slice(0, 4) + '-' + chars.slice(4);
	const id = crypto.randomUUID();
	const pollToken = token();
	const pairUntil = now + 300000;
	const expiresAt = now + hours * 3600000;
	await db
		.prepare(
			'DELETE FROM cloud_grants WHERE expires_at<=? OR (pair_until<=? AND lease_hash IS NULL)'
		)
		.bind(now, now)
		.run();
	const created = await db
		.prepare(
			`INSERT INTO cloud_grants
 (id,code_hash,poll_hash,repository,scope,pair_until,expires_at)
 SELECT ?,?,?,?,?,?,? WHERE (SELECT COUNT(*) FROM cloud_grants WHERE pair_until>?)<100 RETURNING id`
		)
		.bind(
			id,
			await hash(code),
			await hash(pollToken),
			repository,
			encodedScope,
			pairUntil,
			expiresAt,
			now
		)
		.first();
	return created
		? syncJson({ id, code, pollToken, pairUntil, repository, scope, expiresAt }, 201)
		: syncProblem(429, 'busy');
}

async function poll(db: D1Database, body: Record<string, unknown>, now: number) {
	if (typeof body.id !== 'string' || typeof body.pollToken !== 'string') return invalid();
	const secret = await hash(body.pollToken);
	const bearer = token();
	const row = await db
		.prepare(
			`UPDATE cloud_grants SET lease_hash=?,poll_hash=NULL
 WHERE id=? AND poll_hash=? AND pair_until>? AND expires_at>? AND approved_at IS NOT NULL
 AND revoked_at IS NULL AND denied_at IS NULL AND lease_hash IS NULL AND scope=? AND repository=? RETURNING *`
		)
		.bind(await hash(bearer), body.id, secret, now, now, encodedScope, repository)
		.first<GrantRow>();
	if (row) return syncJson({ status: 'approved', lease: { ...details(row), bearer } });
	const pending = await db
		.prepare('SELECT * FROM cloud_grants WHERE id=? AND poll_hash=?')
		.bind(body.id, secret)
		.first<GrantRow>();
	if (!pending || pending.revoked_at !== null) return refused();
	if (pending.pair_until <= now) return syncJson({ status: 'expired' }, 410);
	return syncJson({ status: pending.denied_at !== null ? 'denied' : 'pending' });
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

async function decide(db: D1Database, action: string, body: Record<string, unknown>, key: string) {
	const { id, code, signature } = body;
	if (action === 'revoke') {
		if (typeof id !== 'string' || !(await signed(key, signature, [action, id]))) return refused();
		const row = await db
			.prepare(
				`UPDATE cloud_grants SET revoked_at=? WHERE id=? AND approved_at IS NOT NULL
 AND revoked_at IS NULL RETURNING *`
			)
			.bind(Date.now(), id)
			.first<GrantRow>();
		return row ? syncJson(details(row)) : refused();
	}
	if (typeof code !== 'string' || !/^[A-Z2-9]{4}-[A-Z2-9]{4}$/.test(code)) return invalid();
	if (action === 'inspect') {
		if (!(await signed(key, signature, [action, code]))) return refused();
		const row = await db
			.prepare('SELECT * FROM cloud_grants WHERE code_hash=? AND pair_until>?')
			.bind(await hash(code), Date.now())
			.first<GrantRow>();
		return row ? syncJson({ ...details(row), code }) : refused();
	}
	return resolveDecision(db, action, body, key);
}

async function resolveDecision(
	db: D1Database,
	action: string,
	body: Record<string, unknown>,
	key: string
) {
	const { id, signature, expiresAt } = body;
	const code = body.code as string;
	if (action !== 'approve' && action !== 'deny') return invalid();
	if (
		typeof id !== 'string' ||
		typeof expiresAt !== 'number' ||
		body.repository !== repository ||
		JSON.stringify(body.scope) !== encodedScope
	)
		return refused();
	if (!(await signed(key, signature, [action, id, code, repository, scope, expiresAt])))
		return refused();
	const digest = await hash(code);
	const now = Date.now();
	const column = action === 'approve' ? 'approved_at' : 'denied_at';
	const row = await db
		.prepare(
			`UPDATE cloud_grants SET ${column}=?,code_hash=NULL WHERE id=? AND code_hash=?
 AND pair_until>? AND expires_at=? AND repository=? AND scope=? AND approved_at IS NULL AND denied_at IS NULL RETURNING *`
		)
		.bind(now, id, digest, now, expiresAt, repository, encodedScope)
		.first<GrantRow>();
	return row ? syncJson(details(row)) : refused();
}

/** Pass the operation and repository resolved by the protected handler, never a caller's claimed permission. */
export async function authorizeCloudWorker(
	db: D1Database,
	request: Request,
	target: unknown,
	operation: unknown
) {
	const match = /^Bearer ([A-Za-z0-9_-]{43})$/.exec(request.headers.get('Authorization') ?? '');
	if (
		!match ||
		target !== repository ||
		typeof operation !== 'string' ||
		!scope.includes(operation)
	)
		return null;
	const row = await db
		.prepare(
			`SELECT * FROM cloud_grants WHERE lease_hash=? AND repository=? AND scope=?
 AND approved_at IS NOT NULL AND denied_at IS NULL AND revoked_at IS NULL AND expires_at>?`
		)
		.bind(await hash(match[1]), repository, encodedScope, Date.now())
		.first<GrantRow>();
	return row ? details(row) : null;
}

export async function cloudGrant(request: Request, action: string, db: D1Database, key: string) {
	if (new URL(request.url).search || request.method !== 'POST') return invalid();
	const value = await readSyncJson(request, 4096);
	if (!value || typeof value !== 'object' || Array.isArray(value)) return invalid();
	const body = value as Record<string, unknown>;
	if (action === 'request') return start(db, body, Date.now());
	if (action === 'status') return poll(db, body, Date.now());
	if (action === 'verify') {
		const lease = await authorizeCloudWorker(db, request, body.repository, body.action);
		return lease ? syncJson(lease) : refused();
	}
	return decide(db, action, body, key);
}
