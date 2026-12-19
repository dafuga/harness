import type { D1Database } from '@cloudflare/workers-types';
import { base64url } from 'jose';
import { SessionRepository } from '../../repositories/projects-sessions/SessionRepository';
import type { SessionRecord, SessionStore } from '../../models/accounts-access/HubAuthStore.types';
import { authSecrets } from '../verification-evidence/server/auth/authSecrets';
import { failure } from '../../routes/(accounts-access)/api/protected-browser/relay';

export const testActor = {
	id: 'google-110000000000000000001',
	email: 'protected-browser-e2e@example.invalid',
	name: 'Protected browser TEST',
	emailVerified: true
};

function testStore(db: D1Database, run: string, verifier: string): SessionStore {
	return {
		async create(record) {
			const row = await db
				.prepare(
					"UPDATE protected_test_sessions SET record=?,verifier='' WHERE run=? AND verifier=? AND record IS NULL AND deadline>? RETURNING run"
				)
				.bind(JSON.stringify(record), run, verifier, Date.now())
				.first();
			if (!row) throw Error('No active sign-in');
		},
		async find(hash) {
			const row = await db
				.prepare('SELECT record FROM protected_test_sessions WHERE run=? AND deadline>?')
				.bind(run, Date.now())
				.first<{ record: string | null }>();
			if (!row?.record) return null;
			const record: SessionRecord = JSON.parse(row.record);
			return record.idHash === hash && record.actor.id === testActor.id ? record : null;
		},
		async devices() {
			return [];
		},
		async removeDevice() {
			return false;
		},
		async touchDevice() {},
		async revoke(hash) {
			await db
				.prepare(
					"DELETE FROM protected_test_sessions WHERE run=? AND json_extract(record,'$.idHash')=?"
				)
				.bind(run, hash)
				.run();
		}
	};
}

export async function testSession(
	db: D1Database,
	secret: string,
	run: string,
	request: Request,
	login: boolean
) {
	if (!/^[a-f0-9]{32}$/.test(run) || !secret) return failure(403);
	const secrets = authSecrets('protected-browser-test/' + run + '/' + secret);
	if (!login) {
		const bearer = /^Bearer ([A-Za-z0-9_-]{43})$/.exec(request.headers.get('Authorization') ?? '');
		if (!bearer) return failure(401);
		const repository = new SessionRepository({
			store: testStore(db, run, ''),
			secrets,
			now: Date.now
		});
		return (await repository.find(bearer[1]!)) ?? failure(401);
	}
	const proof = request.headers.get('Authorization')?.match(/^Bearer ([A-Za-z0-9_-]{43})$/)?.[1];
	if (!proof) return failure(401);
	const verifier = base64url.encode(
		new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(proof)))
	);
	const store = testStore(db, run, verifier);
	const repository = new SessionRepository({ store, secrets, now: Date.now });
	try {
		const { credential } = await repository.issue({
			actor: testActor,
			kind: 'native',
			resource: 'projects',
			parentHash: null
		});
		return Response.json(
			{ credential, actor: testActor },
			{ headers: { 'cache-control': 'private, no-store' } }
		);
	} catch {
		return failure(403);
	}
}
