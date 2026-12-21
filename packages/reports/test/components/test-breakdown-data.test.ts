import { expect, test } from 'vitest';
import { toBuildBadgeData } from '../../src/lib/projects-sessions/hub-home/BuildStatusFactory';
import type { PartBuiltWireEntry } from '../../src/lib/projects-sessions/hub-home/BuildStatusFactory.types';
import { toTestBreakdown } from '../../src/lib/projects-sessions/hub-home/TestStatusFactory';
import type { TestStatusData } from '../../src/components/projects-sessions/hub-home/testRun.types';

const status: TestStatusData = {
	status: 'not-tested',
	visual: true,
	currentSha: 'bbbbbbb',
	lastTestedSha: 'aaaaaaa',
	behindCount: 2
};
const run = {
	commitSha: 'a'.repeat(40),
	rows: [
		{ id: 'u', name: 'refuses a stranger', kind: 'unit', result: 'ok', durationMs: 4 },
		{ id: 's', name: 'phone', kind: 'screenshot', result: 'fail', matchPercent: 81 }
	]
};

test('a run record splits into unit and screenshot rows and keeps gaps empty', () => {
	const data = toTestBreakdown('PlansPage', status, run)!;
	expect(data).toMatchObject({ behindCount: 2, ranOn: null, runDetail: null });
	expect(data.units).toEqual([expect.objectContaining({ id: 'u', description: '' })]);
	expect(data.cases).toEqual([expect.objectContaining({ id: 's', matchPercent: 81 })]);
	expect(data.cases[0]).not.toHaveProperty('referencePercent');
});

test('no recorded rows means no breakdown', () => {
	expect(toTestBreakdown('PlansPage', status, null)).toBeNull();
	expect(toTestBreakdown('PlansPage', status, { ...run, rows: [] })).toBeNull();
});

function entry(id: string, buildId?: string): PartBuiltWireEntry {
	return {
		id,
		kind: 'page',
		group: 'Pages',
		status: 'built-differs',
		connected: true,
		connectionNote: null,
		build: { version: null, commit: null, branch: 'main', pr: 7, recordedAt: null },
		matchPercent: 62,
		comparisonStatus: 'compared',
		comparisonNote: null,
		designMatch: {
			part: id,
			targetPercent: 90,
			maxRounds: 5,
			status: 'max-rounds-reached',
			finalMatchPercent: 62,
			totalElapsedMs: 10,
			needsReview: true,
			rounds: [],
			...(buildId ? { buildId, planTitle: 'Hub', differences: 3 } : {})
		},
		percentBuilt: null,
		builtParts: null,
		totalParts: null,
		stillToBuild: []
	};
}

test('a needs-review match lists the parts of its own build only', () => {
	const entries = [entry('PlansPage', 'one'), entry('PlanRow', 'one'), entry('Other', 'two')];
	const match = toBuildBadgeData(entries[0], entries).designMatch!;
	expect(match.planTitle).toBe('Hub');
	expect(match.parts?.map((part) => [part.id, part.differences])).toEqual([
		['PlansPage', 3],
		['PlanRow', 3]
	]);
});

test('a record without build details shows none, not the current checkout', () => {
	const match = toBuildBadgeData(entry('PlansPage')).designMatch!;
	for (const key of ['parts', 'planTitle', 'branch', 'prNumber'])
		expect(match).not.toHaveProperty(key);
});
