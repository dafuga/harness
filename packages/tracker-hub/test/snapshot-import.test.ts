import process from 'node:process';
import { prepareSplitClaims, splitClaimsFixture } from './support/areaLandingFixture';
import { DatabaseSync } from 'node:sqlite';
import { execFileSync } from 'node:child_process';
import { TrackerNativeRuntimeService } from '../../../src/services/projects-sessions/TrackerNativeRuntimeService';
import { trackerUpstreamLink } from '../../../src/services/projects-sessions/tracker-node-service/trackerUpstreamLink';
import { fixturePolicy, primary } from '../../../test/support/trackerDispatcherFixture';
import { withTempDir } from '../../../test/support/temporary';
import { expect, test } from 'vitest';
import { type HubWorkerFixture, startHubWorker } from './support/hubWorkerFixture';

test('admin snapshot preserves source values, projects native records and refuses conflicting retries', async () => {
	const token = 'synthetic-snapshot-token-32-characters';
	const secret = 'synthetic-primary-test-peer-key';
	const hub = await startHubWorker({
		importToken: token,
		nodeSecrets: { TRACKER_NODE_SECRET_ALPHA: secret, TRACKER_JOBS_NODE: 'alpha' }
	});
	const send = (table: string, rows: unknown[], key = token) =>
		hub.fetch('/admin/import/snapshot', {
			method: 'POST',
			headers: { authorization: 'Bearer ' + key },
			body: JSON.stringify({ table, offset: 0, rows, source: 'daniel-primary-mbp' })
		});
	try {
		const items = [{ id: 'i', sensitive: '1', schedule_off: '0', clocks: '{}', updated_at: null }];
		expect((await send('items', items, 'wrong')).status).toBe(401);
		const response = await send('items', items);
		expect(response.status).toBe(200);
		expect(await response.json()).toMatchObject({
			count: 1,
			columns: { sensitive: expect.stringMatching(/^[a-f0-9]{64}$/) }
		});
		expect((await send('items', items)).status).toBe(200);
		expect((await send('items', [{ ...items[0], sensitive: '0' }])).status).toBe(409);
		const [{ state }] = await hub.query<{ state: string }>('SELECT state FROM items');
		expect(JSON.parse(state)).toMatchObject({ sensitive: 1, schedule_off: 0 });
		await assertImportedClaim(hub, token, secret, send);
		expect((await send('runs', [{ id: 17, item_id: 'i', queued_at: 42 }])).status).toBe(200);
		expect(await hub.query('SELECT id,node FROM runs')).toEqual([
			{ id: '17', node: 'daniel-primary-mbp' }
		]);
		const draft = sampleDraft();
		expect((await send('outgoing_drafts', [draft])).status).toBe(200);
		expect(await hub.query('SELECT id,status FROM outgoing_drafts')).toEqual([
			{ id: 'd', status: 'draft' }
		]);
		expect((await send('meta', [{ k: 'large', v: 'v'.repeat(2406702) }])).status).toBe(200);
		expect(await hub.query("SELECT length(v) n FROM meta WHERE k='large'")).toEqual([
			{ n: 2406702 }
		]);
	} finally {
		await hub.stop();
	}
});

function sampleDraft() {
	const message = JSON.stringify({
		account: 'a',
		channel: 'slack',
		to: ['b'],
		cc: [],
		body: 'test'
	});
	return {
		id: 'd',
		itemId: 'i',
		conversationId: 'c',
		by: 'a',
		at: 1,
		message,
		revision: 1,
		status: 'draft',
		delivery: 'idle',
		updatedBy: 'a',
		updatedAt: 1,
		receipt: null,
		attempt: null
	};
}

test('MOCK signed NUC claim holds only the overlapping Mac launch during a starts lease', () =>
	withTempDir('claims-', async (root) => {
		const fixture = await splitClaimsFixture(primary);
		const { hub } = fixture;
		const db = new DatabaseSync(':memory:');
		try {
			const { ids, lease } = await prepareSplitClaims(fixture, primary);
			const launched: string[] = [];
			let clock = Date.now();
			const runtime = splitRuntime(db, root, fixture, { lease, launched, now: () => clock });
			for (const [id, area] of [
				[ids[1], 'src/a/file'],
				[ids[2], 'src/b']
			]) {
				runtime.store.appendLocal({
					itemId: id,
					fields: {
						title: id,
						notes: 'Areas: ' + area,
						project: 'Harness',
						kind: 'task',
						status: 'open',
						auto: id,
						launch_source: 'manual',
						computer: primary
					}
				});
				await runtime.scheduler!.tick(new AbortController().signal);
				if (id === ids[1]) {
					// Held for the overlap, and recorded as waiting; the alert only comes after 5 minutes.
					const admission = runtime.store.getMeta('tracker_area_admission:' + id);
					expect(JSON.parse(admission!)).toMatchObject({
						waits: [expect.stringContaining('waiting for nuc0000001')],
						alerted: []
					});
					expect(runtime.store.getMeta('watchdog_alerts') ?? '').not.toContain('nuc0000001');
					clock += 5 * 60_000;
					await runtime.scheduler!.tick(new AbortController().signal);
					expect(runtime.store.getMeta('watchdog_alerts')).toContain('waiting for nuc0000001');
					runtime.store.appendLocal({ itemId: id, fields: { status: 'blocked', auto: null } });
				}
			}
			expect(launched).toEqual([ids[2]]);
			expect(await hub.query('SELECT node,id FROM area_claims ORDER BY rowid')).toEqual([
				{ node: 'dcnuc3', id: ids[0] },
				{ node: primary, id: ids[2] }
			]);
		} finally {
			db.close();
			await hub.stop();
		}
	}));

function splitRuntime(
	db: DatabaseSync,
	root: string,
	{ hub, mac, signed }: Awaited<ReturnType<typeof splitClaimsFixture>>,
	{
		lease,
		launched,
		now
	}: { lease: { job: string; owner: string }; launched: string[]; now: () => number }
) {
	return new TrackerNativeRuntimeService(db, {
		node: primary,
		role: 'hub',
		now,
		ownsJob: (job) => job === 'starts',
		fleetLinks: [trackerUpstreamLink({ url: hub.origin, nodeScoped: true }, mac, 'hub', false)],
		hostEffects: {
			launch: {
				driver: '/fixture',
				repositories: { Harness: { repo: root, platform: 'macos' } }
			}
		},
		dispatch: {
			policy: fixturePolicy(Date.now),
			runner: {
				observe: async () => undefined,
				async start({ run }) {
					const operation = JSON.stringify(['start', run.item_id, run.auto_token]);
					expect(
						await signed(primary, 'job-fence', {
							...lease,
							action: 'record',
							generation: 2,
							operation,
							result: primary
						})
					).toMatchObject({ allowed: true });
					launched.push(
						execFileSync(process.execPath, ['-p', 'process.argv[1]', run.item_id], {
							encoding: 'utf8'
						}).trim()
					);
					return undefined;
				}
			}
		}
	});
}
async function assertImportedClaim(
	hub: HubWorkerFixture,
	token: string,
	secret: string,
	send: (table: string, rows: unknown[]) => Promise<Response>
) {
	const claim = {
		id: 'i',
		repo: 'fixture/test',
		node: 'dcnuc3',
		token: 'manual:nuc',
		attempt: 2,
		areas: '["src/a"]'
	};
	for (let i = 0; i < 2; i++) expect((await send('tracker_area_claims', [claim])).status).toBe(200);
	expect(
		(
			await hub.fetch('/admin/job-owner', {
				method: 'POST',
				headers: { authorization: 'Bearer ' + token },
				body: JSON.stringify({ job: 'claims', owner: 'worker', generation: 0 })
			})
		).status
	).toBe(200);
	const responseClaim = await hub.send({
		node: 'alpha',
		secret,
		method: 'POST',
		path: '/sync/area-claim',
		text: JSON.stringify({
			id: 'mac',
			repo: claim.repo,
			token: 'manual:mac',
			areas: ['src/a/file']
		})
	});
	expect(await responseClaim.json()).toMatchObject({ allowed: false, holders: ['i'] });
	expect(await hub.query('SELECT * FROM area_claims')).toEqual([claim]);
}
