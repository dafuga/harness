// @harness-uid u_g2wtin2uoe
// Loopback only. The test host injects the principal and installed plan, never the HTTP client.
import { readFileSync, mkdtempSync, rmSync, existsSync } from 'node:fs';
import { resolve, join } from 'node:path';
import { install, mockSession, wire } from './DesignFactory.event';
import { resolveQuery } from './DesignFactory.query';
import { sqlite, withPostgres } from './DesignFactory.database';
import { buildPlan, defaultPlan } from './UIBuildFactory.build';
import type { Principal } from '../packages/engine/src/index';
import type {
	PreferencePersistence,
	RecordDatabase,
	SavedPreferences
} from './DesignFactory.database.types';
import { ZodError } from 'zod';

export const out = resolve('.cache/harness/rbscd6');
export const owner: Principal = {
	...mockSession,
	grants: [...mockSession.grants, 'plans:read', 'plans:detail']
};
export const keys = { rows: 'plans/mock-owner/list', state: 'plans/mock-owner/preferences' };
const asset = (file: string) => readFileSync(join(out, file), 'utf8');
const json = (value: unknown) => JSON.stringify(value).replaceAll('<', '\\u003c');
export function seedDatabase(
	db: RecordDatabase,
	plan: ReturnType<typeof defaultPlan> = defaultPlan()
) {
	const data = asset('design.html').match(
		/<script type="application\/json" id="initial">([\s\S]*?)<\/script>/
	)?.[1];
	if (!data) throw Error('Generate the mock Plans design first');
	const rows = JSON.parse(data);
	const fields = plan.actions.policies;
	db.create(keys.rows, rows);
	db.create(keys.state, {
		user: Object.fromEntries(
			fields.filter((f) => f.location === 'account').map((f) => [f.name, false])
		),
		history: [],
		receipts: [],
		journal: []
	});
}
export function service(db: RecordDatabase, plan: ReturnType<typeof defaultPlan> = defaultPlan()) {
	const { bindings, policies, gaps } = wire(
		plan.actions.bindings,
		undefined,
		plan.actions.policies
	);
	if (gaps.length) throw Error('Unimplemented triggers');
	const storage: PreferencePersistence = {
		read() {
			const row = db.read<SavedPreferences>(keys.state);
			if (!row) throw Error('Missing preferences');
			return row;
		},
		commit: (expected, payload) => db.replace(keys.state, expected, payload)
	};
	const server = install(bindings, policies, storage);
	function connection(actor: Principal) {
		const { payload, revision } = storage.read();
		const allowed = policies.filter(
			(p) =>
				p.location === 'account' &&
				(p.read === 'owner' || actor.grants.includes('preferences:read'))
		);
		const user = Object.fromEntries(allowed.map((f) => [f.name, payload.user[f.name] ?? false]));
		return { engine: db.engine, bindings, policies, user, revision };
	}
	async function query(raw: unknown, actor: Principal | null) {
		if (!actor) return { status: 401 };
		if (
			actor.owner !== owner.owner ||
			actor.actor !== owner.actor ||
			actor.workspace !== owner.workspace
		)
			return { status: 403 };
		if ((raw as { operation?: string } | null)?.operation === 'plans.preference') {
			try {
				const result = server.request(raw, actor);
				if (!result.applied && result.reason !== 'duplicate')
					return { status: result.reason === 'unconfirmed' ? 500 : 409 };
				return {
					status: 200,
					...connection(actor),
					events: result.answer,
					duplicate: !result.applied
				};
			} catch (error) {
				if (error instanceof ZodError) return { status: 400 };
				if (error instanceof Error && ['Refused', 'Unwired'].includes(error.message))
					return { status: 403 };
				throw error;
			}
		}
		return resolveQuery(
			raw,
			actor,
			async () =>
				db.read<ReturnType<typeof import('./DesignFactory.plansFixture').readRecords>>(keys.rows)?.payload
		);
	}
	async function render(actor: Principal | null) {
		const result = await query(plan.data.query, actor);
		if (!actor || !('data' in result) || result.status !== 200)
			return new Response('Access denied', { status: result.status });
		const state = connection(actor);
		const { renderData } = require(join(out, 'server.cjs'));
		const { head, body } = renderData(result.data, state);
		return new Response(
			`<!doctype html><html lang="en"><head><meta charset="utf-8">
    <meta name="viewport" content="width=device-width,initial-scale=1"><title>Plans · Test database</title>
    <style>${asset('client.css')}</style>${head}</head><body><div id="sample">${body}</div>
    <script id="initial" type="application/json">${json(result.data)}</script>
    <script id="connection" type="application/json">${json(state)}</script>
    <script>${asset('client.js').replaceAll('</script', '<\\/script')}</script></body></html>`,
			{
				headers: {
					'Content-Type': 'text/html; charset=utf-8',
					'Cache-Control': 'no-store',
					'X-Frame-Options': 'DENY'
				}
			}
		);
	}
	return { query, render };
}

export function listen(
	db: RecordDatabase,
	actor: Principal | null = owner,
	plan: ReturnType<typeof defaultPlan> = defaultPlan()
) {
	const app = service(db, plan);
	const host = Bun.serve({
		hostname: '127.0.0.1',
		port: 0,
		maxRequestBodySize: 8192,
		async fetch(request, server) {
			const origin = 'http://127.0.0.1:' + server.port;
			const url = new URL(request.url);
			if (url.origin !== origin) return new Response(null, { status: 403 });
			if (request.method === 'GET' && url.pathname === '/') return app.render(actor);
			if (request.method !== 'POST' || url.pathname !== '/query')
				return new Response(null, { status: 404 });
			if (request.headers.get('origin') !== origin || request.headers.get('x-plans-spike') !== '1')
				return new Response(null, { status: 403 });
			const reply = await app.query(await request.json().catch(() => null), actor);
			return Response.json(reply, {
				status: reply.status,
				headers: { 'Cache-Control': 'no-store' }
			});
		},
		error() {
			return new Response('Test service error', { status: 500 });
		}
	});
	return host;
}

export async function withSqlite(run: (open: () => RecordDatabase) => Promise<void>) {
	const dir = mkdtempSync(join(out, 'db-'));
	try {
		await run(() => sqlite(join(dir, 'test.sqlite')));
	} finally {
		rmSync(dir, { recursive: true });
		if (existsSync(dir)) throw Error('SQLite cleanup failed');
	}
}

if (import.meta.main) {
	const engine = process.argv[2] ?? 'sqlite';
	if (!['sqlite', 'postgresql'].includes(engine)) throw Error('Choose sqlite or postgresql');
	const use = engine === 'sqlite' ? withSqlite : withPostgres;
	await use(async (open) => {
		const db = open();
		try {
			const plan = JSON.parse(asset('built.plan.json'));
			if (buildPlan(plan).html !== asset('built.html')) throw Error('Rebuild before serving');
			seedDatabase(db, plan);
			const host = listen(db, owner, plan);
			console.log(
				db.engine + ' test page ' + host.url + ' · Ctrl-C closes and removes this test database'
			);
			await new Promise<void>((done) => {
				process.once('SIGINT', () => done());
				process.once('SIGTERM', () => done());
			});
			await host.stop(true);
		} finally {
			db.close();
		}
	});
}
