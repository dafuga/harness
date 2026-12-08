import { expect, it } from 'vitest';
import { planSharedModules } from '../../../src/commands/development-tooling/factory-command/factoryPlanShared';
import { loadDoorLockFixture } from '../../support/factories/doorLockFixture';

/** DoorLock with the outside actions a review factory such as DesignFactory declares. */
function reviewFactorySpec() {
	const spec = loadDoorLockFixture();
	spec.steps[0].outsideActions = ['fs:read-brief', 'tracker:read-item'];
	spec.steps[2].outsideActions = ['render:headless-browser', 'git:commit', 'tracker:comment'];
	spec.steps[4].id = 'record-approval';
	spec.steps[4].outsideActions = ['git:read', 'fs:write-design-dir'];
	return spec;
}

it('reuses existing shared modules and names where each one lives', () => {
	const mods = new Map(planSharedModules(reviewFactorySpec()).map((mod) => [mod.id, mod]));
	expect(mods.get('commit-and-ask')).toMatchObject({
		status: 'exists',
		where: expect.stringContaining('factory-review-service/commitAndAsk.ts'),
		usedBy: ['check-schedule', 'record-approval']
	});
	expect(mods.get('record-approval')).toMatchObject({
		status: 'exists',
		usedBy: ['record-approval']
	});
	expect(mods.get('tracker-item')).toMatchObject({
		status: 'move',
		where: expect.stringContaining('build-command/buildTracker.ts')
	});
	expect(mods.get('sheet-renderer')?.status).toBe('move');
	expect(mods.get('model-call')?.usedBy).toEqual(['decide-unlock']);
	for (const action of ['git:read', 'fs:write-design-dir', 'fs:read-brief']) {
		expect([...mods.values()].some((mod) => mod.covers.includes(action))).toBe(true);
	}
});

it('lists an outside action no shared module covers as a new shared module', () => {
	const spec = loadDoorLockFixture();
	spec.steps[1].outsideActions = ['payments:charge'];
	const mod = planSharedModules(spec).find((entry) => entry.id === 'payments:charge');
	expect(mod).toMatchObject({ status: 'new', where: null, usedBy: ['verify-pin'] });
});
