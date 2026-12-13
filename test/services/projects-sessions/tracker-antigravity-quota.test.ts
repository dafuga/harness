import { execFileSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { expect, test, vi } from 'vitest';
import { TrackerPersistenceService } from '../../../src/services/projects-sessions/TrackerPersistenceService';
import {
	trackerAntigravityQuotaRefresh,
	trackerAntigravityRemaining,
	trackerAntigravitySonnetAvailable
} from '../../../src/services/projects-sessions/tracker-native-runtime-service/trackerQuotaReading';
import { withTempDir } from '../../support/temporary';

test('Antigravity quota refresh passes OS USER and LOGNAME even when stripped from process.env', () =>
	withTempDir('agy-account-env-', async (directory) => {
		const account = execFileSync('/usr/bin/id', ['-un'], { encoding: 'utf8' }).trim();
		const agy = join(directory, 'agy');
		const program = `#!/usr/bin/env node
const expected = ${JSON.stringify(account)};
if (process.env.USER !== expected || process.env.LOGNAME !== expected) process.exit(42);
if (process.argv[2] === 'models') {
	process.stdout.write('claude-sonnet-5-5-low\\nclaude-sonnet-5-5-medium\\nclaude-sonnet-5-5-high\\n');
	process.exit(0);
}
process.stdout.write(JSON.stringify({
	status: 'SUCCESS',
	response: 'Claude and GPT models\\tWeekly Limit Remaining\\t80%\\nClaude and GPT models\\tFive Hour Limit Remaining\\t65%\\nGemini Models\\tWeekly Limit Remaining\\t50%\\nGemini Models\\tFive Hour Limit Remaining\\t50%'
}));
`;
		writeFileSync(agy, program, { mode: 0o700 });
		const database = new DatabaseSync(':memory:');
		const store = new TrackerPersistenceService(database, 'daniel-primary-mbp', {});
		vi.stubEnv('USER', '');
		vi.stubEnv('LOGNAME', '');
		try {
			const refresh = trackerAntigravityQuotaRefresh(store, agy, {
				now: () => 1_000_000,
				partnerRefilled: () => {}
			});
			await refresh(new AbortController().signal);
			expect(trackerAntigravityRemaining(store, 'antigravity-claude-gpt', 1_000_000)).toBe(65);
			expect(trackerAntigravityRemaining(store, 'gemini', 1_000_000)).toBe(50);
			expect(trackerAntigravitySonnetAvailable(store, 1_000_000)).toBe(true);
		} finally {
			vi.unstubAllEnvs();
			database.close();
		}
	}));
