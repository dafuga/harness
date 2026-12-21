import { expect, test } from 'vitest';
import { appGate } from '../../../src/utils/development-tooling/appBuild';
test('an absent layout reference blocks a live run before model or landing', () => {
	const { blockers } = appGate(process.cwd(), ['PlansPage'], () => {
		throw Error('missing crop');
	});
	expect(blockers.some((s) => s.includes('AppShell-plans-default-phone'))).toBe(true);
});
test('pages without an approved build reference build against the prototype crops', () => {
	const gate = appGate(
		process.cwd(),
		['PlansPage'],
		() => ({}) as never,
		() => undefined
	);
	expect(gate.blockers).toEqual([]);
	expect(gate.pendingReferences).toContain('page-PlansPage-default-phone');
	expect(gate.pendingReferences).toContain('component-AppShell-plans-default-desktop');
});
import { mkdtempSync, readFileSync, rmSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
	activeAppReview,
	appReview,
	reviewAppRound,
	exportProposals
} from '../../../src/utils/development-tooling/appBuildWorker';
import { readReference } from '../../../scripts/shared-checks/checkUnitReferences';
import { approvedBuild } from '../../../scripts/shared-checks/checkUnitBuildReference';

test('first passing render proposes exact bytes without approving or publishing a failing render', () => {
	const dir = mkdtempSync(join(tmpdir(), 'app-proposal-'));
	try {
		const review = appReview(process.cwd(), ['PlansPage'], dir, dir);
		const shot = review.shots.get('page-PlansPage-default-phone')!;
		const ref = readReference(process.cwd(), shot);
		const round = (passed: boolean) =>
			activeAppReview.run(review, () =>
				reviewAppRound(
					[{ cropId: shot.id, referenceSha256: ref.sha256, passed }],
					new Map([[shot.id, { bytes: ref.image }]]),
					dir
				)
			);
		round(false);
		expect(readdirSync(dir)).toEqual([]);
		round(true);
		const batch = exportProposals(review);
		expect(batch.count).toBe(1);
		const [record] = JSON.parse(readFileSync(batch.file!, 'utf8'));
		expect(record).toMatchObject({
			id: shot.id,
			actual: ref.image.toString('base64'),
			build: { previous: null, match: 100 }
		});
		expect(approvedBuild(shot.id, dir)).toBeUndefined();
		round(false);
		expect(exportProposals(review).count).toBe(0);
	} finally {
		rmSync(dir, { recursive: true, force: true });
	}
}, 15000);
