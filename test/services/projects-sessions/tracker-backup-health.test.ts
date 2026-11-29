import { rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test } from 'vitest';
import { trackerHealthBackupChecks } from '../../../src/services/projects-sessions/tracker-health-service/trackerHealthBackupChecks';
import { trackerBackupFixture } from '../../support/trackerBackupFixture';

test('status checks the newest backup on disk and alerts Chief of Staff when it changed', async () => {
	const hub = await trackerBackupFixture('2026-11-27T04:00:00Z');
	await hub.tick();
	const path = join(hub.directory, 'tracker-2026-11-27.db.gz');
	const status = async () => (await hub.api('GET', '/status')).backup;
	expect(await status()).toMatchObject({ stale: false, file_error: null });
	writeFileSync(path, 'replaced');
	expect(await status()).toMatchObject({
		stale: true,
		file_error: expect.stringContaining('is 8 bytes on disk')
	});
	expect(trackerHealthBackupChecks({ backup: await status() })).toMatchObject([
		{ ok: false, severity: 'fail', detail: expect.stringContaining('8 bytes') }
	]);
	await hub.tick();
	await hub.tick();
	expect(hub.alerts()).toMatchObject([{ needs_daniel: 0, question: null }]);
	expect(hub.review(hub.alerts()[0].chief_review)?.fields.question).toContain('8 bytes');
	rmSync(path);
	expect(await status()).toMatchObject({
		stale: true,
		file_error: expect.stringContaining('is missing')
	});
	expect(await hub.api('POST', '/backup/now')).toMatchObject({ ok: true });
	expect(await status()).toMatchObject({ stale: false, file_error: null });
	expect(hub.alerts()).toMatchObject([{ status: 'done' }]);
});
