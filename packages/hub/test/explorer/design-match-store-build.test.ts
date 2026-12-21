import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test } from 'vitest';
import { readDesignMatchReports } from '../../src/lib/explorer/readDesignMatchStore';

const crop = (toleranceApproved: boolean) => ({ toleranceApproved, differences: [{}, {}] });
const report = (extra: object, crops?: object[]) => ({
	part: 'PlansPage',
	targetPercent: 90,
	maxRounds: 5,
	status: 'max-rounds-reached',
	finalMatchPercent: 62,
	totalElapsedMs: 10,
	recordedAt: '2026-01-01T00:00:00.000Z',
	rounds: [
		{ round: 1, matchPercent: 62, elapsedMs: 10, targetPercent: 90, targetMet: false, crops }
	],
	...extra
});

function read(part: object) {
	const root = mkdtempSync(join(tmpdir(), 'design-match-'));
	try {
		const folder = join(root, '.cache', 'harness', 'design-match');
		mkdirSync(folder, { recursive: true });
		const index = { schemaVersion: 1, parts: { PlansPage: part } };
		writeFileSync(join(folder, 'index.json'), JSON.stringify(index));
		return readDesignMatchReports(root).get('PlansPage')!;
	} finally {
		rmSync(root, { recursive: true, force: true });
	}
}

test('keeps the build and counts differences nobody approved', () => {
	const summary = read(report({ buildId: 'one', planTitle: 'Hub' }, [crop(false), crop(true)]));
	expect(summary).toMatchObject({ buildId: 'one', planTitle: 'Hub', differences: 2 });
});

test('a record without these fields leaves them out', () => {
	const summary = read(report({}));
	for (const key of ['buildId', 'planTitle', 'differences'])
		expect(summary).not.toHaveProperty(key);
});
