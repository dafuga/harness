import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test } from 'vitest';
import { toPartTests } from '$reports/lib/projects-sessions/hub-home/TestFactory.breakdown';
import { readTestRuns } from '../../src/lib/factories/TestFactory.readRuns';

const sha = 'a'.repeat(40);
const row = { id: 'u1', name: 'PlansPage', kind: 'unit', result: 'ok', durationMs: 12 };

function read(files: Record<string, string>) {
	const root = mkdtempSync(join(tmpdir(), 'test-runs-'));
	try {
		const folder = join(root, '.cache', 'harness', 'test-runs');
		mkdirSync(folder, { recursive: true });
		for (const [name, text] of Object.entries(files)) writeFileSync(join(folder, name), text);
		return readTestRuns(root);
	} finally {
		rmSync(root, { recursive: true, force: true });
	}
}

test('reads one record per part and skips what is not one', () => {
	const record = JSON.stringify({ commitSha: sha, ranOn: 'linux', rows: [row] });
	const runs = read({ 'PlansPage.json': record, 'Broken.json': '{', 'Other.json': '{}' });
	expect([...runs.keys()]).toEqual(['PlansPage']);
});

test('gives the sheet its data on the tested version and says so on a newer one', () => {
	const record = { commitSha: sha, rows: [row, { ...row, id: 'u2', result: 'fail' }] };
	const tested = toPartTests('PlansPage', record, sha, true);
	expect(tested?.test).toMatchObject({ status: 'failing', passed: 1, total: 2 });
	expect(tested?.testBreakdown.units).toHaveLength(2);
	const newer = toPartTests('PlansPage', record, 'b'.repeat(40), true);
	expect(newer?.test).toMatchObject({ status: 'not-tested', lastTestedSha: 'aaaaaaa' });
	expect(toPartTests('PlansPage', record, null, true)).toBeNull();
});
