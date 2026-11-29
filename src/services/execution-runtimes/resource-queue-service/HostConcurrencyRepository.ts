// @harness-uid u_n3chscdtuq
import { resourceDatabase } from './resourceDatabase';
import type { HostConcurrencyState } from './HostConcurrencyRepository.types';

/** The two launch paths serialize decisions through the same host's resource database. */
export class HostConcurrencyRepository {
	private readonly db;

	constructor(home: string) {
		this.db = resourceDatabase(home);
	}

	update<T>(decide: (state: HostConcurrencyState) => T): T {
		this.db.exec('BEGIN IMMEDIATE');
		try {
			const row = this.db
				.query("SELECT data FROM resource_state WHERE id='agent-concurrency'")
				.get() as { data: string } | undefined;
			const state: HostConcurrencyState = row ? JSON.parse(row.data) : { target: 0, modules: {} };
			const result = decide(state);
			this.db
				.query(
					"INSERT INTO resource_state(id,data) VALUES ('agent-concurrency',?) ON CONFLICT(id) DO UPDATE SET data=excluded.data"
				)
				.run(JSON.stringify(state));
			this.db.exec('COMMIT');
			return result;
		} catch (error) {
			this.db.exec('ROLLBACK');
			throw error;
		}
	}

	close(): void {
		this.db.close();
	}
}
