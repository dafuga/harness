import { confirmReceipt } from '@dafuga01/factory-runtime/modules/confirmReceipt';
import { respond } from '@dafuga01/factory-runtime/modules/respond';
import type { D1Database } from '@cloudflare/workers-types';
import { z } from 'zod';
import type { GrantEnv } from '../../routes/api/cloud-grants/cloudGrant.types';
import { fromBase64Url } from '../../routes/api/sync/syncBase64';
import { VaultFactory, projectRequests } from './VaultFactory';
const encoder = new TextEncoder();
const { json, refuse } = respond({
	refusals: {
		refused: [403, 'refused'],
		'invalid-input': [400, 'invalid-input']
	}
});
const confirmWrite = confirmReceipt({ outcomes: ['recorded', 'revoked'] });
const refused = () => refuse('refused');
const uuid = z.uuid();

async function signed(key: string, signature: unknown, fields: unknown[]) {
	if (typeof signature !== 'string') return false;
	const bytes = fromBase64Url(key);
	const proof = fromBase64Url(signature);
	if (bytes?.length !== 65 || bytes[0] !== 4 || proof?.length !== 64) return false;
	try {
		const device = await crypto.subtle.importKey(
			'raw',
			new Uint8Array(bytes),
			{ name: 'ECDSA', namedCurve: 'P-256' },
			false,
			['verify']
		);
		const message = encoder.encode(JSON.stringify(['cloud-grants-v1', ...fields]));
		return await crypto.subtle.verify(
			{ name: 'ECDSA', hash: 'SHA-256' },
			device,
			new Uint8Array(proof),
			message
		);
	} catch {
		return false;
	}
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
	return json({ requests: projectRequests(results, Date.now()) });
}

function hasDistinctKeys(
	env: Pick<GrantEnv, 'HARNESS_CLOUD_PHONE_KEY' | 'HARNESS_CLOUD_DEVICE_KEY'>
) {
	return Boolean(
		env.HARNESS_CLOUD_PHONE_KEY &&
		env.HARNESS_CLOUD_DEVICE_KEY &&
		env.HARNESS_CLOUD_PHONE_KEY !== env.HARNESS_CLOUD_DEVICE_KEY
	);
}

function isObjectBody(body: unknown): body is Record<string, unknown> {
	return Boolean(body && typeof body === 'object' && !Array.isArray(body));
}

async function applyDecision(
	db: D1Database,
	action: string,
	body: Record<string, unknown>,
	key: string
) {
	if (typeof body.id !== 'string' || !uuid.safeParse(body.id).success)
		return refuse('invalid-input');
	if (action === 'revoke') return revoke(db, key, body.id, body.signature);
	if (action !== 'approve' && action !== 'deny') return refuse('invalid-input');
	const intent = VaultFactory(action, body, Date.now());
	if (!intent) return refused();
	const { id, code, expiresAt } = intent;
	if (!(await signed(key, body.signature, [action, id, code, expiresAt]))) return refused();
	return recordDecision(db, intent);
}

/** The pinned phone signs the exact intent. Only a matching atomic write confirms it. */
export async function VaultServerFactory(
	db: D1Database,
	action: string,
	body: Record<string, unknown>,
	env: Pick<GrantEnv, 'HARNESS_CLOUD_PHONE_KEY' | 'HARNESS_CLOUD_DEVICE_KEY'>
) {
	if (!hasDistinctKeys(env)) return refused();
	if (!isObjectBody(body)) return refuse('invalid-input');
	if (action === 'list') return list(db, body, env.HARNESS_CLOUD_DEVICE_KEY, Date.now());
	return applyDecision(db, action, body, env.HARNESS_CLOUD_PHONE_KEY);
}

async function recordDecision(
	db: D1Database,
	intent: NonNullable<ReturnType<typeof VaultFactory>>
) {
	const { action, id, code, expiresAt } = intent;
	const column = action === 'approve' ? 'approved_at' : 'denied_at';
	const now = Date.now();
	const row = await db
		.prepare(
			`UPDATE OR IGNORE cloud_grants SET ${column}=? WHERE id=? AND code=? AND expires_at=?
 AND expires_at>? AND pair_until>? AND approved_at IS NULL AND denied_at IS NULL
 AND revoked_at IS NULL AND redeemed_at IS NULL RETURNING id,expires_at,pair_until,${column} AS recorded`
		)
		.bind(now, id, code, expiresAt, now, now)
		.first<{ id: string; expires_at: number; pair_until: number; recorded: number }>();
	const completed = Date.now();
	const verified = confirmWrite(row, {
		parse: (value) =>
			value && typeof value === 'object'
				? (value as { id: string; expires_at: number; pair_until: number; recorded: number })
				: undefined,
		match: (item) =>
			item.id === id &&
			item.recorded === now &&
			item.expires_at === expiresAt &&
			Number.isSafeInteger(item.pair_until) &&
			item.pair_until > completed &&
			expiresAt > completed
				? 'recorded'
				: undefined
	});
	return verified.confirmed ? json({ ok: true }) : refused();
}
async function revoke(db: D1Database, key: string, id: string, signature: unknown) {
	const action = 'revoke';
	if (!(await signed(key, signature, [action, id]))) return refused();
	const result = await db
		.prepare(
			'UPDATE cloud_grants SET revoked_at=? WHERE id=? AND approved_at IS NOT NULL AND revoked_at IS NULL RETURNING id'
		)
		.bind(Date.now(), id)
		.first<{ id: string }>();
	const verified = confirmWrite(result, {
		parse: (value) => (value && typeof value === 'object' ? (value as { id: string }) : undefined),
		match: (item) => (item.id === id ? 'revoked' : undefined)
	});
	return verified.confirmed ? json({ ok: true }) : refused();
}
