import { expect, test } from 'vitest';
import { ModuleStatusService } from '../../../src/services/projects-sessions/ModuleStatusService';
import { passedContractReview } from '../../../src/services/projects-sessions/module-status-service/contractReview';
import { moduleStatusFixture, statusTime } from '../../support/moduleStatusFixture';

test('counts distinct units, exact main evidence and attributable work in the last hour', async () => {
	const f = await moduleStatusFixture();
	try {
		const service = new ModuleStatusService({
			harness: { root: f.harness, queues: f.queues },
			harbor: { root: f.harbor, planRef: 'review-plan' }
		});
		const [harness, harbor] = (await service.read(statusTime)).projects;
		expect(harness).toMatchObject({
			main: f.harnessMain,
			total: 5,
			contracts: { written: 3, reviewed: 2, missing: 1, exempt: 1 },
			modules: { built: 2, landed: 2, queued: 1, failed: 0, running: 0 },
			lastHour: [{ device: 'mb2', built: 1 }],
			etaHours: 2,
			queueRevisions: [f.queueRevision]
		});
		expect(harbor).toMatchObject({
			main: f.harborMain,
			total: 2,
			unscoped: 1,
			contracts: { written: 2, reviewed: 1, missing: 0, exempt: 0 },
			modules: { built: 1, landed: 1, queued: null, failed: null, running: null },
			lastHour: [],
			etaHours: null
		});
		expect(harbor.planRevision).not.toBe(harbor.main);
		const pastWindow = (await service.read(statusTime + 3_600_000)).projects[0];
		expect(pastWindow.lastHour).toEqual([{ device: 'mb2', built: 0 }]);
		expect(pastWindow.etaHours).toBeNull();
	} finally {
		await f.dispose();
	}
});

test.each([
	['opus 2026-11-29 pass · neon pending', true],
	['opus 2026-11-29 fail · neon 2026-11-29 pass', true],
	['opus sample review · neon pending', false],
	['sonnet 2026-11-29 pass', false],
	[{ reviewer: 'neon', date: '2026-11-29', verdict: 'fail' }, false],
	[{ reviewer: 'opus', date: 'invalid', verdict: 'pass' }, false]
])('requires a dated passing verdict by Opus or Neon for %j', (value, expected) => {
	expect(passedContractReview(value)).toBe(expected);
});
