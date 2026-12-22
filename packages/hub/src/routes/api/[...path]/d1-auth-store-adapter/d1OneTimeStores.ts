// @harness-uid u_dr3b33ngdf
import type { D1OneTimeStores } from '../../../../utils/networking-security/d1OneTimeStores';
import type { D1Like } from './D1AuthStoreAdapter';
import type {
	ChallengeRecord,
	ExchangeStore,
	GithubStateRecord,
	OneTimeStore
} from '../../../../models/accounts-access/HubAuthStore.types';
import type { AuthRecordValidator } from '../../../../validators/accounts-access/AuthRecordValidator';

/** DELETE ... RETURNING removes and returns in one statement, so only one caller gets the row. */
const CLAIM = 'WHERE id_hash = ? AND expires_at > ? RETURNING *';

const EXCHANGE_COLUMNS =
	'id, challenge, nonce_hash, code_hash, resource, audience, action, environment, origin, status, subject, parent_hash, expires_at, callback, device_name';
// One conditional write serializes racing attempts. Only typed codes spend an attempt.
const APPROVE_EXCHANGE = `UPDATE auth_native_exchanges
	SET status = CASE WHEN code_hash = ?6 THEN 'approved'
			WHEN failed_attempts >= 2 THEN 'consumed' ELSE 'pending' END,
		failed_attempts = failed_attempts + CASE WHEN code_hash = ?6 THEN 0 ELSE 1 END,
		subject = CASE WHEN code_hash = ?6 THEN ?1 ELSE subject END,
		parent_hash = CASE WHEN code_hash = ?6 THEN ?2 ELSE parent_hash END,
		code_hash = CASE WHEN code_hash = ?6 THEN COALESCE(?3, code_hash) ELSE code_hash END,
		expires_at = CASE WHEN code_hash = ?6 THEN MIN(expires_at, COALESCE(?4, expires_at)) ELSE expires_at END
	WHERE id = ?5 AND status = 'pending' AND expires_at > ?7 AND (callback IS NULL OR code_hash = ?6)
	RETURNING status`;

function challenges(db: D1Like, records: AuthRecordValidator): OneTimeStore<ChallengeRecord> {
	return {
		async create(record) {
			const insert =
				'INSERT INTO auth_challenges (id_hash, nonce, csrf_hash, expires_at) VALUES (?, ?, ?, ?)';
			await db
				.prepare(insert)
				.bind(record.idHash, record.nonce, record.csrfHash, record.expiresAt)
				.run();
		},
		async claim(idHash, now) {
			const row = await db
				.prepare(`DELETE FROM auth_challenges ${CLAIM}`)
				.bind(idHash, now)
				.first();
			return row ? records.challenge(row) : null;
		}
	};
}

function githubStates(db: D1Like, records: AuthRecordValidator): OneTimeStore<GithubStateRecord> {
	return {
		async create(r) {
			const insert =
				'INSERT INTO auth_github_states (id_hash, session_hash, actor_id, grant_generation, verifier_cipher, expires_at) VALUES (?, ?, ?, ?, ?, ?)';
			const binding = [r.idHash, r.sessionHash, r.actorId, r.grantGeneration];
			await db
				.prepare(insert)
				.bind(...binding, r.verifierCipher, r.expiresAt)
				.run();
		},
		async claim(idHash, now) {
			const query = `DELETE FROM auth_github_states ${CLAIM}`;
			const row = await db.prepare(query).bind(idHash, now).first();
			return row ? records.githubState(row) : null;
		}
	};
}

function exchanges(db: D1Like, records: AuthRecordValidator): ExchangeStore {
	return {
		async create(r) {
			const insert = `INSERT INTO auth_native_exchanges (${EXCHANGE_COLUMNS}) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`;
			const scope = [r.resource, r.audience, r.action, r.environment, r.origin];
			await db
				.prepare(insert)
				.bind(
					r.id,
					r.challenge,
					r.nonceHash,
					r.codeHash,
					...scope,
					r.status,
					r.subject,
					r.parentHash,
					r.expiresAt,
					r.callback === undefined ? null : String(r.callback),
					r.deviceName ?? null
				)
				.run();
		},
		async find(id) {
			const row = await db
				.prepare('SELECT * FROM auth_native_exchanges WHERE id = ?')
				.bind(id)
				.first();
			return row ? records.exchange(row) : null;
		},
		async approve(a) {
			const row = await db
				.prepare(APPROVE_EXCHANGE)
				.bind(
					a.subject,
					a.parentHash,
					a.callbackCodeHash ?? null,
					a.callbackExpiresAt ?? null,
					a.id,
					a.codeHash,
					a.now
				)
				.first<{ status: string }>();
			return row?.status === 'approved';
		},
		async refuse(id, now) {
			const update =
				"UPDATE auth_native_exchanges SET status = 'consumed' WHERE id = ? AND status = 'pending' AND callback IS NULL AND expires_at > ? RETURNING status";
			return Boolean(await db.prepare(update).bind(id, now).first());
		},
		async claim(id, now) {
			const update =
				"UPDATE auth_native_exchanges SET status = 'consumed' WHERE id = ? AND status = 'approved' AND expires_at > ? RETURNING *";
			const row = await db.prepare(update).bind(id, now).first();
			return row ? records.exchange(row) : null;
		}
	};
}

export function d1OneTimeStores(db: D1Like, records: AuthRecordValidator): D1OneTimeStores {
	return {
		challenges: challenges(db, records),
		githubStates: githubStates(db, records),
		exchanges: exchanges(db, records)
	};
}
