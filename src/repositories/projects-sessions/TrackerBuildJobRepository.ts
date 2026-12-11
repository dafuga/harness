// @harness-uid u_rrdu6jpubv
import type { SqliteDatabase } from '../../core/development-tooling/sqliteTypes';
import type { TrackerItemRow } from './TrackerItemReadRepository.types';
import type {
	TrackerBuildJobCandidate,
	TrackerBuildJobLease
} from './TrackerBuildJobRepository.types';

const schema = `CREATE TABLE IF NOT EXISTS tracker_build_jobs (
	item TEXT NOT NULL, vote TEXT NOT NULL, host TEXT NOT NULL, token TEXT NOT NULL UNIQUE,
	attempt INTEGER NOT NULL, expires INTEGER NOT NULL, cores REAL NOT NULL, ramGB REAL NOT NULL,
	finished INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (item, vote)
)`;

/** One lease per resolved build review vote, retained after completion to suppress replay. */
export class TrackerBuildJobRepository {
	constructor(private readonly database: SqliteDatabase) {
		database.exec(schema);
	}

	candidates(now: number): TrackerBuildJobCandidate[] {
		return this.database
			.prepare(
				`SELECT i.*, j.host AS previous_host, j.attempt
			FROM items i LEFT JOIN tracker_build_jobs j ON j.item = i.id AND j.vote = json_extract(i.clocks, '$.answered_at')
			WHERE i.deleted = 0 AND i.task_type = 'build' AND i.kind = 'task' AND i.resolved = 1
			AND i.needs_daniel = 0 AND i.status IN ('open', 'in_progress') AND i.question LIKE 'Review the %'
			AND (j.item IS NULL OR (j.finished = 0 AND j.expires <= ?))
			ORDER BY i.answered_at, i.id`
			)
			.all(now) as unknown as TrackerBuildJobCandidate[];
	}

	active(now: number): TrackerBuildJobLease[] {
		return this.database
			.prepare('SELECT * FROM tracker_build_jobs WHERE finished = 0 AND expires > ?')
			.all(now) as unknown as TrackerBuildJobLease[];
	}

	item(id: string): TrackerItemRow | undefined {
		return this.database.prepare('SELECT * FROM items WHERE id = ? AND deleted = 0').get(id) as
			| TrackerItemRow
			| undefined;
	}

	reserve(lease: TrackerBuildJobLease, now: number): boolean {
		const { item, vote, host, token, attempt, expires, cores, ramGB } = lease;
		return (
			this.database
				.prepare(
					`INSERT INTO tracker_build_jobs (item, vote, host, token, attempt, expires, cores, ramGB)
			VALUES (?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT (item, vote) DO UPDATE SET
			host = excluded.host, token = excluded.token, attempt = excluded.attempt, expires = excluded.expires,
			cores = excluded.cores, ramGB = excluded.ramGB WHERE finished = 0 AND tracker_build_jobs.expires <= ?`
				)
				.run(item, vote, host, token, attempt, expires, cores, ramGB, now).changes === 1
		);
	}

	leased(token: string, host: string, now: number): TrackerBuildJobLease | undefined {
		return this.database
			.prepare(
				'SELECT * FROM tracker_build_jobs WHERE token = ? AND host = ? AND finished = 0 AND expires > ?'
			)
			.get(token, host, now) as TrackerBuildJobLease | undefined;
	}

	renew(token: string, expires: number): void {
		this.database
			.prepare('UPDATE tracker_build_jobs SET expires = ? WHERE token = ?')
			.run(expires, token);
	}

	finish(token: string): void {
		this.database.prepare('UPDATE tracker_build_jobs SET finished = 1 WHERE token = ?').run(token);
	}
}
