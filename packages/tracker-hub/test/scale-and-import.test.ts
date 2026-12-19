import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test } from 'vitest';
import { nodeSecretEnvKey } from '../src/lib/projects-sessions/auth/trackerSyncAuth';
import { startHubWorker, type HubWorkerFixture } from './support/hubWorkerFixture';

const FULL_COPY_ITEM_COUNT = 5044;
const LARGE_NOTE_BYTES = 128 * 1024;
const IMPORT_TOKEN = 'synthetic-import-token-scale-test-32b';

async function postAdmin(hub: HubWorkerFixture, path: string, body: unknown, token = IMPORT_TOKEN) {
	return hub.fetch(path, {
		method: 'POST',
		headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
		body: JSON.stringify(body)
	});
}

async function importScaleFixtures(hub: HubWorkerFixture, largeNote: string): Promise<void> {
	expect(
		(
			await postAdmin(hub, '/admin/import/meta', {
				rows: [
					{ k: 'db_id', v: 'scale-imported-db-id' },
					{ k: 'created_at', v: '1765900000000' }
				]
			})
		).status
	).toBe(200);
	for (let offset = 0; offset < FULL_COPY_ITEM_COUNT; offset += 500) {
		const ops = [];
		const end = Math.min(offset + 500, FULL_COPY_ITEM_COUNT);
		for (let i = offset; i < end; i++) {
			const seq = i + 1;
			const hlc = `${String(1_765_900_000_000 + seq).padStart(15, '0')}-000001-dcnuc3`;
			ops.push({
				seq,
				op_id: hlc,
				item_id: `item-${String(seq).padStart(5, '0')}`,
				fields: { title: `Scale item ${seq}`, status: 'open' },
				hlc,
				node: 'dcnuc3'
			});
		}
		expect((await postAdmin(hub, '/admin/import/ops', { ops })).status).toBe(200);
	}
	const noteHlc = `${String(1_765_900_100_000).padStart(15, '0')}-000001-dcnuc3`;
	const noteOp = {
		seq: FULL_COPY_ITEM_COUNT + 1,
		op_id: noteHlc,
		item_id: 'item-00001',
		fields: { 'note+': largeNote },
		hlc: noteHlc,
		node: 'dcnuc3'
	};
	expect((await postAdmin(hub, '/admin/import/ops', { ops: [noteOp] })).status).toBe(200);
}

async function verifyLargeNoteSync(hub: HubWorkerFixture, secret: string, importedNote: string) {
	const pullRes = await hub.send({
		method: 'GET',
		path: `/sync/pull?since=${FULL_COPY_ITEM_COUNT}&limit=10`,
		node: 'dcnuc3',
		secret
	});
	const page = (await pullRes.json()) as { ops: Array<{ fields: Record<string, unknown> }> };
	expect(page.ops).toHaveLength(1);
	expect(page.ops[0].fields['note+']).toBe(importedNote);

	const pushedNote = 'PUSHED-128K:' + 'b'.repeat(LARGE_NOTE_BYTES) + ':END';
	const pushHlc = `${String(1_765_900_200_000).padStart(15, '0')}-000001-dcnuc3`;
	const pushOp = {
		op_id: pushHlc,
		item_id: 'item-00001',
		fields: { 'note+': pushedNote },
		hlc: pushHlc,
		node: 'dcnuc3'
	};
	const pushRes = await hub.send({
		method: 'POST',
		path: '/sync/push',
		node: 'dcnuc3',
		secret,
		text: JSON.stringify({ node: 'dcnuc3', ops: [pushOp] })
	});
	expect(pushRes.status).toBe(200);
	expect(await pushRes.json()).toMatchObject({ applied: 1, last: FULL_COPY_ITEM_COUNT + 2 });
}

test('imports full 5,044-item scale and syncs 128 KiB large notes end-to-end', async () => {
	const secret = 'synthetic-secret-dcnuc3-scale-32bytes';
	const hub = await startHubWorker({
		node: 'cloudflare-hub',
		importToken: IMPORT_TOKEN,
		syncSecret: '',
		nodeSecrets: { [nodeSecretEnvKey('dcnuc3')]: secret }
	});
	try {
		const importedNote = 'IMPORTED-128K:' + 'a'.repeat(LARGE_NOTE_BYTES) + ':END';
		expect((await postAdmin(hub, '/admin/import/meta', { rows: [] }, 'wrong-token')).status).toBe(
			401
		);
		await importScaleFixtures(hub, importedNote);
		const statusRes = await hub.fetch('/admin/import/status', {
			headers: { authorization: `Bearer ${IMPORT_TOKEN}` }
		});
		expect(statusRes.status).toBe(200);
		expect(await statusRes.json()).toEqual({
			ok: true,
			db_id: 'scale-imported-db-id',
			max: FULL_COPY_ITEM_COUNT + 1,
			counts: { ops: FULL_COPY_ITEM_COUNT + 1, items: FULL_COPY_ITEM_COUNT, item_notes: 1, meta: 2 }
		});
		await verifyLargeNoteSync(hub, secret, importedNote);
	} finally {
		await hub.stop();
	}
}, 20_000);

test('numeric run replays update once per machine without scanning archived copies', async () => {
	const hub = await startHubWorker({});
	const report = (node: string, runs: unknown[]) =>
		hub.send({ method: 'POST', path: '/sync/machine', node, text: JSON.stringify({ runs }) });
	try {
		const runs = Array.from({ length: 5000 }, (_, i) => ({
			id: 5000 - i,
			state: 'running',
			detail: 'a'.repeat(800)
		}));
		for (let i = 0; i < 2; i++) expect((await report('alpha', runs)).status).toBe(200);
		expect(await hub.query('SELECT count(*) n FROM runs')).toEqual([{ n: 5000 }]);
		await hub.query("INSERT INTO runs VALUES ('legacy','beta','{}',9999999999999)");
		await report('beta', [{ id: 5000, state: 'queued' }]);
		const reply = await report('alpha', [{ id: 5000, state: 'finished' }]);
		expect(((await reply.json()) as { run_history: unknown[] }).run_history).toEqual([
			{ node: 'beta', id: 5000, state: 'queued' }
		]);
		const history = ((await (await report('beta', [])).json()) as { run_history: unknown[] })
			.run_history;
		expect(history).toHaveLength(200);
		expect(history[0]).toEqual({ node: 'alpha', id: 5000, state: 'finished' });
		expect(await hub.query('SELECT count(*) n FROM runs')).toEqual([{ n: 5002 }]);
	} finally {
		await hub.stop();
	}
});

test('MOCK launch checks use a compact replay ledger even with duplicate legacy runs', async () => {
	const hub = await startHubWorker({ nodeSecrets: { TRACKER_NODE_SECRET_ALPHA: 'mock-alpha' } });
	try {
		await hub.send({
			method: 'POST',
			path: '/sync/machine',
			node: 'alpha',
			secret: 'mock-alpha',
			text: '{}'
		});
		await hub.query(`WITH RECURSIVE seq(n) AS (VALUES(1) UNION ALL SELECT n+1 FROM seq WHERE n<5000)
			INSERT INTO runs SELECT n,'alpha','{"item_id":"old","auto_token":"repeat"}',1 FROM seq`);
		await hub.query(
			`UPDATE runs SET payload='{"item_id":"new","auto_token":"changed"}' WHERE id='1'`
		);
		expect(await hub.query('SELECT item,token FROM started_runs ORDER BY item')).toEqual([
			{ item: 'new', token: 'changed' },
			{ item: 'old', token: 'repeat' }
		]);
	} finally {
		await hub.stop();
	}
});

test('MOCK migrates archived launches across multiple chunks without deleting history', async () => {
	const persistPath = mkdtempSync(join(tmpdir(), 'start-history-'));
	let hub = await startHubWorker({ persistPath });
	try {
		const read = () => hub.send({ method: 'GET', path: '/sync/pull?since=0', node: 'alpha' });
		await read();
		await hub.query(`WITH RECURSIVE seq(n) AS (VALUES(1) UNION ALL SELECT n+1 FROM seq WHERE n<9000)
   INSERT INTO runs SELECT n,'alpha',json_object('item_id','task','started_at',n,'model',case when n=5 then 'muse-ember-1.1' else 'other' end,'auto_token',CAST(n%3 AS TEXT)),1 FROM seq`);
		await hub.query('DELETE FROM started_runs');
		await hub.query('DELETE FROM start_backfill');
		await hub.query('DELETE FROM review_backfill');
		await hub.query('DELETE FROM review_runs');
		await hub.stop();
		hub = await startHubWorker({ persistPath });
		expect((await read()).status).toBe(200);
		await expect
			.poll(() => hub.query('SELECT cursor,ceiling FROM start_backfill'))
			.toEqual([{ cursor: 9000, ceiling: 9000 }]);
		expect(await hub.query('SELECT count(*) n FROM started_runs')).toEqual([{ n: 3 }]);
		await expect
			.poll(() => hub.query('SELECT item,latest,ember FROM review_runs'))
			.toEqual([{ item: 'task', latest: '9000', ember: 1 }]);
		expect(await hub.query('SELECT count(*) n FROM runs')).toEqual([{ n: 9000 }]);
	} finally {
		await hub.stop();
		rmSync(persistPath, { recursive: true, force: true });
	}
});
