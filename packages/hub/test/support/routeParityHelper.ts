import { readFileSync } from 'node:fs';
import { expect } from 'vitest';
import type { Actor } from 'collaboration';
import { createD1AuthStore } from '../../src/adapters/d1-auth-store-adapter/D1AuthStoreAdapter';
import type { D1Statement } from '../../src/adapters/d1-auth-store-adapter/D1AuthStoreAdapter';
import { authSecrets } from '../../src/lib/verification-evidence/server/auth/authSecrets';
import { RequestSessionService } from '../../src/lib/verification-evidence/server/auth/request-session-service/RequestSessionService';
import { SessionRepository } from '../../src/repositories/projects-sessions/SessionRepository';
import { SESSION_COOKIE } from '../../src/utils/accounts-access/authCookies';
import { ORIGIN, SECRET } from './authFixture';

const MIGRATIONS = [
	'0001-auth-ephemeral-state.sql',
	'0002-rate-limits.sql',
	'0006-account-devices.sql',
	'0007-browser-session-devices.sql'
].map((file) => readFileSync(new URL(`../../db/migrations/${file}`, import.meta.url), 'utf8'));

type SqlValue = string | number | null | Uint8Array;
interface SqlEngine {
	exec(sql: string): void;
	prepare(sql: string): {
		get(...params: SqlValue[]): unknown;
		all(...params: SqlValue[]): unknown[];
		run(...params: SqlValue[]): unknown;
	};
}

function statement(engine: SqlEngine, query: string, values: SqlValue[] = []): D1Statement {
	return {
		bind: (...next) => statement(engine, query, next as SqlValue[]),
		first: async <T>() => (engine.prepare(query).get(...values) ?? null) as T | null,
		all: async <T>() => ({ results: engine.prepare(query).all(...values) as T[] }),
		run: async () => engine.prepare(query).run(...values)
	};
}

/** Real RequestSessionService + SessionRepository backed by an in-memory SQLite D1 fake. */
export async function createRealSessionHarness(initialNow = Date.now()) {
	const sqlite = await import('node:sqlite');
	const engine = new sqlite.DatabaseSync(':memory:') as unknown as SqlEngine;
	for (const sql of MIGRATIONS) engine.exec(sql);
	const db = { prepare: (q: string) => statement(engine, q) } as unknown as D1Database;
	let clock = initialNow;
	const now = () => clock;
	const store = createD1AuthStore(db as never);
	const repository = new SessionRepository({
		store: store.sessions,
		secrets: authSecrets(SECRET),
		now
	});
	const sessions = new RequestSessionService({ sessions: repository, origin: ORIGIN });
	const platformEnv = {
		DB: db,
		HARNESS_SESSION_SECRET: SECRET,
		HARNESS_PUBLIC_ORIGIN: ORIGIN,
		HARNESS_GOOGLE_CLIENT_ID: 'client-id.apps.googleusercontent.com',
		HARNESS_ENVIRONMENT: 'staging'
	} as unknown as App.Platform['env'];

	return {
		db,
		sessions,
		repository,
		platformEnv,
		advance: (ms: number) => {
			clock += ms;
		},
		issueBrowserCookie: async (actor: Actor) => {
			const issued = await repository.issue({
				kind: 'browser',
				actor,
				resource: 'projects',
				parentHash: null
			});
			return { cookie: `${SESSION_COOKIE}=${issued.credential}`, record: issued.record };
		},
		issueNativeBearer: async (actor: Actor) => {
			const issued = await repository.issue({
				kind: 'native',
				actor,
				resource: 'projects',
				parentHash: null
			});
			return { authorization: `Bearer ${issued.credential}`, record: issued.record };
		}
	};
}

/** Asserts that an old catch-all response and a new thin-route response match in status and body. */
export async function assertSameResponse(oldRes: Response, newRes: Response, label: string) {
	expect(newRes.status, `${label} status`).toBe(oldRes.status);
	expect(await newRes.json(), `${label} body`).toEqual(await oldRes.json());
}
