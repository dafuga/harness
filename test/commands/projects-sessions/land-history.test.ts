import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test } from 'vitest';
import {
	parseUnitReceipt,
	readBranchLastTested,
	recordBranchLastTested
} from '../../../src/workflows/projects-sessions/land-pull-request/landUnitRunner';
import { head1, head2, mergeSha, tree1 } from './land.fixture';

test('branch history storage and unit receipt parser handle pinned commits cleanly', () => {
	const dir = mkdtempSync(join(tmpdir(), 'harness-land-history-'));
	try {
		expect(readBranchLastTested(dir, 'main')).toBeUndefined();
		recordBranchLastTested(dir, 'main', mergeSha);
		expect(readBranchLastTested(dir, 'main')).toBe(mergeSha);
	} finally {
		rmSync(dir, { recursive: true, force: true });
	}
	const validLine = JSON.stringify({
		head: head1,
		tree: tree1,
		passed: true,
		total: 1,
		cached: 0,
		elapsedMs: 50,
		rows: [{ id: 'unit.a', elapsedMs: 50 }]
	});
	expect(parseUnitReceipt(`some noise\n${validLine}`, head1)?.passed).toBe(true);
	expect(parseUnitReceipt(validLine, head2)).toBeUndefined();
});
