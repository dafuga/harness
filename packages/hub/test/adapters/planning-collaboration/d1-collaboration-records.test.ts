import { readFileSync } from 'node:fs';
import { test } from 'vitest';
import { expect } from '../../../../../test/verificationExpect';
import { measureWorkload } from '../../../../../test/support/measureWorkload';
import { recordExampleCases } from '../../../../../test/support/recordExampleCases';
import { D1CollaborationRecordsAdapter } from '../../../src/adapters/planning-collaboration/D1CollaborationRecordsAdapter';
import { sheets } from '../../support/hubHomeFixture';

const migration = readFileSync(
	new URL('../../../db/migrations/0010-hub-collaboration-records.sql', import.meta.url),
	'utf8'
);
const unit = 'hub.adapter.planning-collaboration-d1-collaboration-records';

function record(state: string, symbol: string, output: unknown) {
	recordExampleCases(
		{ unitId: unit, symbol, state, evidence: 'examples-cases', file: state + '.json' },
		[{ name: 'Private D1 with migration 0010 applied', input: { migration: '0010' }, output }]
	);
}

test('Confirms one of two concurrent writers', () =>
	measureWorkload(unit, 'private D1 compare-and-swap', compareAndSwapCase));

async function compareAndSwapCase() {
	const { db, close } = await sheets(migration);
	try {
		const adapter = new D1CollaborationRecordsAdapter(db);
		const { revision, records } = await adapter.read();
		expect(revision).toBe('0'.repeat(40));
		const results = await Promise.all([
			adapter.compareAndSwap(revision, records),
			new D1CollaborationRecordsAdapter(db).compareAndSwap(revision, records)
		]);
		const revisions = results.filter((result) => result !== null);
		expect(revisions).toHaveLength(1);
		expect(revisions[0]).toMatch(/^[a-f0-9]{40}$/);
		expect(revisions[0]).not.toBe(revision);
		expect(await adapter.read()).toEqual({ records, revision: revisions[0] });
		record(
			'confirms-one-of-two-concurrent-writers',
			'D1CollaborationRecordsAdapter.compareAndSwap',
			{
				committed: revisions.length,
				conflicted: results.length - revisions.length
			}
		);
	} finally {
		await close();
	}
}

test('Refuses reads when the private records row is missing', () =>
	measureWorkload(unit, 'private D1 missing records row', missingRecordsCase));

async function missingRecordsCase() {
	const { db, close } = await sheets(migration);
	try {
		await db.prepare('DELETE FROM hub_collaboration_records').run();
		const adapter = new D1CollaborationRecordsAdapter(db);
		const failure = await adapter.read().catch((error: unknown) => error);
		expect(failure).toMatchObject({ code: 'unavailable' });
		record(
			'refuses-reads-when-the-private-records-row-is-missing',
			'D1CollaborationRecordsAdapter.read',
			{
				code: (failure as { code: string }).code
			}
		);
	} finally {
		await close();
	}
}
