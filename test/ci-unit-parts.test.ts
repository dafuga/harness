import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import type { UnitJob } from '../scripts/shared-checks/checkUnitProtocol.types';
import { joinParts, type PartReceipt } from '../scripts/shared-checks/TestFactory/checkUnitParts';
import {
	isPartial,
	shard,
	shardNote
} from '../scripts/shared-checks/TestFactory/checkUnitSelection';

const jobs = ['a', 'b.e2e', 'c', 'd.e2e', 'e', 'f', 'g'].map(
	(id) => ({ id, testFile: id + '.test.ts' }) as unknown as UnitJob
);
const head = 'h'.repeat(40);
const receipt = (index: number, over: Partial<PartReceipt> = {}): PartReceipt => {
	const rows = shard(jobs, { shard: `${index}/3` } as object).map((job) => ({ id: job.id }));
	const base = { head, tree: 't', trial: false, passed: true, cached: 0, total: rows.length };
	return { ...base, rows, ...shardNote(), ...over };
};

it('splits the units so that each is in exactly one part and the slow ones are spread', () => {
	const parts = [1, 2, 3].map((i) =>
		shard(jobs, { shard: `${i}/3` } as object).map((job) => job.id)
	);
	expect(parts.flat().sort()).toEqual(jobs.map((job) => job.id).sort());
	expect(parts.map((part) => part.filter((id) => id.endsWith('.e2e')).length)).toEqual([1, 1, 0]);
	expect(shard(jobs, {})).toBe(jobs);
	for (const bad of ['0/3', '4/3', '1', 'x/y']) expect(() => shard(jobs, { shard: bad })).toThrow();
});

it('a part of a full run is allowed and alone never counts as the whole', () => {
	expect(isPartial({ full: true, shard: '1/8' } as object)).toBe(true);
	expect(() => isPartial({ full: true, only: 'x' })).toThrow('Full runs');
});

it('passes only when every part has its own pass', () => {
	const whole = joinParts([receipt(1), receipt(2), receipt(3)], head);
	expect(whole.verdict).toBe('passed');
	expect(whole.receipt).toMatchObject({ passed: true, total: 7, cached: 0 });
	expect(whole.receipt!.rows).toHaveLength(7);
});

it.each([
	['a missing part', [receipt(1), undefined, receipt(3)], 'no result'],
	['no parts at all', [undefined, undefined, undefined], 'no result'],
	['a receipt of another commit', [receipt(1), receipt(2, { head: 'x' }), receipt(3)], 'no result'],
	['one part twice', [receipt(1), receipt(1), receipt(3)], 'no result'],
	['another selection', [receipt(1), receipt(2, { tree: 'u' }), receipt(3)], 'no result'],
	['a failed part', [receipt(1), receipt(2, { passed: false }), receipt(3)], 'failed'],
	['failed and missing', [receipt(1, { passed: false }), undefined, receipt(3)], 'failed']
])('never passes with %s', (_case, parts, verdict) => {
	const result = joinParts(parts, head);
	expect(result.verdict).toBe(verdict);
	expect(result.receipt?.passed ?? false).toBe(false);
});

it('runs eight parts with their own limit and a result job that cannot be skipped', () => {
	const workflow = readFileSync('.github/workflows/harness-verify.yml', 'utf8');
	for (const text of [
		'part: [1, 2, 3, 4, 5, 6, 7, 8]',
		'--shard "${{ matrix.part }}/8"',
		'fail-fast: false',
		'needs: units\n',
		'if: always()',
		'"$RUNNER_TEMP/parts" 8 "$COMMIT"'
	])
		expect(workflow).toContain(text);
	expect(workflow.match(/timeout-minutes:/g)).toHaveLength(2);
});
