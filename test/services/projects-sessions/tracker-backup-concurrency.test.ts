import { expect, test } from 'vitest';
import {
	concurrentBackupTestTimeoutMs,
	concurrentBackupWinners
} from '../../support/trackerBackupFixture';
import { createTempDirectory } from '../../support/temporary';

test(
	'two databases racing for an empty backup folder leave exactly one owner',
	async () => {
		const root = await createTempDirectory('tracker-backup-race-');
		expect(await concurrentBackupWinners(root)).toEqual([1]);
	},
	concurrentBackupTestTimeoutMs
);
