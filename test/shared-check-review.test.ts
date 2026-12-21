import { expect, test } from 'vitest';
import { reviewBody, submitReview } from '../scripts/shared-checks/checkUnitReview';
import { digest } from '../scripts/shared-checks/checkUnitReferences';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

test('a signed-off build does not allow a design difference or a changed part', () => {
	const dir = mkdtempSync(join(tmpdir(), 'review-scope-'));
	try {
		const input = (part: string) =>
			reviewBody('page-TasksPage-default-phone', 'v1', digest(part), digest('source'), [
				Buffer.from('reference'),
				Buffer.from('actual'),
				Buffer.from('diff')
			]);
		const body = input('part'),
			key = digest(body);
		const record = {
			key,
			scope: 'build-reference',
			actor: 'owner',
			at: new Date().toISOString(),
			action: 'approve'
		};
		const file = join(dir, key + '.receipt');
		writeFileSync(file, JSON.stringify(record));
		expect(submitReview(body, dir)).toBe(false);
		writeFileSync(file, JSON.stringify({ ...record, scope: 'exact-pixel-difference' }));
		expect(submitReview(body, dir)).toBe(true);
		expect(submitReview(input('changed'), dir)).toBe(false);
	} finally {
		rmSync(dir, { recursive: true, force: true });
	}
});
