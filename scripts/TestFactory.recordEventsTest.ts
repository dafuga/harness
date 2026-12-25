// @harness-uid u_ceism2zdqm
import assert from 'node:assert/strict';
import {
	d1Driver,
	sqliteDriver,
	databasePlan,
	asyncRecords,
	d1Records,
	type RecordDriver,
	type DatabaseEvent
} from '../packages/engine/src/lib/development-tooling/recordEvents';
const rules = {
	version: 1,
	fields: [
		{ collection: 'profiles', field: 'notes.private', read: 'role.editor', write: 'role.editor' },
		{ collection: 'profiles', field: 'name', read: 'owner', write: 'owner' },
		{ collection: 'tasks', field: 'status', read: 'owner', write: 'owner' }
	],
	triggers: ['added', 'changed', 'deleted'].map((event) => ({
		collection: 'tasks',
		field: 'status',
		event,
		factory: 'TaskStatusFactory'
	}))
};
export async function databaseChecks(
	driver: RecordDriver,
	open: (callback: (e: DatabaseEvent) => Promise<void>) => ReturnType<typeof asyncRecords>
) {
	const events: DatabaseEvent[] = [];
	let fail = false;
	const db = open(async (e) => {
		events.push(e);
		if (fail) throw Error('offline');
	});
	assert.throws(() => databasePlan({ ...rules, fields: [] }));
	assert.throws(() => databasePlan({ ...rules, triggers: [...rules.triggers, ...rules.triggers] }));
	assert.throws(() => asyncRecords(driver, rules, {}));
	await db.migrate();
	const own = db.forAccount({ actor: 'a', owner: 'a' });
	const guest = db.forAccount({ actor: 'b', owner: 'a' });
	const editor = db.forAccount({ actor: 'b', owner: 'a', roles: ['editor'] });
	await assert.rejects(guest.write('profiles', 'one', null, { name: 'x' }), /denied/);
	await assert.rejects(own.write('profiles', 'one', null, { unknown: 'x' }), /denied/);
	assert.equal(await own.write('profiles', 'one', null, { name: 'Alice' }), true);
	assert.equal(await editor.write('profiles', 'one', 0, { 'notes.private': 'only editor' }), true);
	assert.deepEqual((await own.read('profiles', 'one'))?.data, { name: 'Alice' });
	assert.deepEqual((await editor.read('profiles', 'one'))?.data, {
		'notes.private': 'only editor'
	});
	assert.equal(await guest.read('profiles', 'one'), null);
	const key = 'tasks/owner/7';
	assert.equal(await db.create(key, { title: "Owner's task" }), true);
	assert.equal(await db.replace(key, 0, { title: 'updated', status: null }), true);
	assert.equal(await db.replace(key, 0, { status: true }), false);
	assert.equal(await db.replace(key, 1, { status: null, title: 'another change' }), true);
	assert.equal(await db.replace(key, 2, { status: 'open' }), true);
	assert.equal(await db.replace(key, 3, {}), true);
	assert.equal(await db.create('other/owner/7', { status: 3 }), true);
	assert.deepEqual(
		events.map((e) => [e.event, e.before, e.after]),
		[
			['added', undefined, null],
			['changed', null, 'open'],
			['deleted', 'open', undefined]
		]
	);
	assert.equal((await db.read(key))?.revision, 4);
	assert.equal(await db.remove(key, 0), false);
	assert.equal(await db.remove(key, 4), true);
	assert.equal(await db.read(key), null);
	const direct = {
		sql: "INSERT INTO spike_records(id,revision,payload) VALUES ('tasks/other/1',0,'{\"status\":true}')"
	};
	await assert.rejects(async () => driver.migrate([direct, direct]));
	assert.equal(await db.read('tasks/other/1'), null);
	assert.equal(await db.dispatch(), 0);
	await driver.query(direct.sql, []);
	assert.equal(await db.dispatch(), 1);
	assert.equal(events.at(-1)?.after, true);
	fail = true;
	await assert.rejects(db.remove('tasks/other/1', 0), /delivery pending/);
	assert.equal(await db.read('tasks/other/1'), null);
	fail = false;
	const failed = events.at(-1)?.id;
	assert.equal(await db.dispatch(), 0);
	assert.equal(await db.create('tasks/another/2', { status: true }), true);
	assert.equal(events.at(-1)?.record, 'tasks/another/2');
	// Simulate expiration of the failed delivery lease without a real-time sleep.
	await driver.query('UPDATE harness_record_events SET expires=0', []);
	assert.equal(await db.dispatch(), 1);
	assert.equal(events.at(-1)?.id, failed);
	assert.equal(events.at(-1)?.event, 'deleted');
	assert.equal(events.at(-1)?.before, true);
	await db.migrate();
	assert.equal(await db.dispatch(), 0);
	assert.equal(events.length, 7);
	console.log(
		driver.engine +
			' passed CRUD, scoped triggers, rollback, direct SQL, retry, stale revision and deduplication'
	);
}

async function run() {
	if (process.argv[2] === 'd1') {
		const { Miniflare, convertV4MiniflareOptions } = await import('miniflare');
		const host = new Miniflare(
			convertV4MiniflareOptions({
				modules: true,
				script: 'export default {fetch(){return new Response("ok")}}',
				d1Databases: ['DB'],

				host: '127.0.0.1',
				compatibilityDate: '2026-09-01'
			})
		);
		try {
			const binding = await host.getD1Database('DB');
			await databaseChecks(d1Driver(binding), (callback) =>
				d1Records(binding, rules, { TaskStatusFactory: callback })
			);
		} finally {
			await host.dispose();
		}
		return;
	}
	const { Database } = await import('bun:sqlite');

	const { withPostgres, socketQuery } = await import('./DesignFactory.database');
	const exercise = (driver: RecordDriver) =>
		databaseChecks(driver, (callback) =>
			asyncRecords(driver, rules, { TaskStatusFactory: callback })
		);
	if (process.argv[2] !== 'postgres') {
		const db = new Database(':memory:');
		try {
			await exercise(sqliteDriver(db));
		} finally {
			db.close();
		}
	}
	await withPostgres(async (_open, socket) => {
		const sql = socketQuery(socket);
		await exercise({
			engine: 'postgresql',
			async migrate(steps) {
				sql('BEGIN;' + steps.map((x) => x.sql).join(';') + ';COMMIT');
			},
			async query(text, values) {
				const bound = text.replace(/\$(\d+)/g, ":'v$1'");
				const args = Object.fromEntries(values.map((v, i) => ['v' + (i + 1), v]));
				if (!text.startsWith('SELECT') && !text.includes('RETURNING')) {
					sql(bound, args);
					return [];
				}
				return JSON.parse(
					sql(
						'WITH output AS (' +
							bound +
							") SELECT COALESCE(json_agg(output),'[]'::json) FROM output",
						args
					)
				);
			}
		});
	});
}
await run();
