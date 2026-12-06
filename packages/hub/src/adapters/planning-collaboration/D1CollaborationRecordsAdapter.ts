// @harness-uid u_v5upetcowf
import type { CollaborationRecords, CollaborationRepository, RecordSnapshot } from 'collaboration';
import { hubFail } from '../../utils/development-tooling/hubJson';
import type { RecordRow } from './D1CollaborationRecordsAdapter.types';

export class D1CollaborationRecordsAdapter implements CollaborationRepository {
	constructor(private readonly db: D1Database) {}

	async read(): Promise<RecordSnapshot> {
		const row = await this.db
			.prepare('SELECT revision, records FROM hub_collaboration_records WHERE id = 1')
			.first<RecordRow>();
		if (!row) return hubFail('unavailable');
		return { revision: row.revision, records: JSON.parse(row.records) as CollaborationRecords };
	}

	async compareAndSwap(expected: string, records: CollaborationRecords): Promise<string | null> {
		return await this.db
			.prepare(
				`UPDATE hub_collaboration_records
				SET records = ?, revision = lower(hex(randomblob(20)))
				WHERE id = 1 AND revision = ? RETURNING revision`
			)
			.bind(JSON.stringify(records), expected)
			.first<string>('revision');
	}
}
