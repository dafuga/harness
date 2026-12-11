import { expect, test } from 'vitest';
import { render } from 'svelte/server';
import ModuleProgress from '../../../src/components/projects-sessions/ModuleProgress.svelte';
import { mergeHomeSnapshots } from '../../../../reports/src/components/projects-sessions/hub-home/hubHomeMerge';
import { parseHomePayload } from '../../../src/routes/api/hub-home/homePayload';
import { LinkedHomeService } from '../../../src/services/networking-security/LinkedHomeService';
import { moduleStatusProjectionFixture } from '../../../../../test/support/moduleStatusProjectionFixture';
import { recordedTracker } from '../../support/recordedTracker';
import { recordedMacAnswer } from '../../support/recordedTrackerMac';

const api = {
	get: async () => ({ computers: [{ hostId: 'a'.repeat(64), name: 'Mac', online: true }] })
};

function linkedOverview(answer: unknown) {
	const service = new LinkedHomeService(
		api as never,
		'owner',
		() => ({ home: async () => answer, close: () => {} }) as never
	);
	return service.read().finally(() => service.close());
}

test('linked Home keeps the aggregate, and stored Home strips it', async () => {
	const answer = await recordedMacAnswer(recordedTracker());
	const status = moduleStatusProjectionFixture('2026-11-29T22:00:00.000Z');
	const linked = { ...answer, liveOverview: { ...answer.liveOverview, moduleStatus: status } };
	expect((await linkedOverview(linked)).snapshot?.liveOverview?.moduleStatus).toEqual(status);
	expect(parseHomePayload(linked)).not.toHaveProperty('liveOverview');
	const bad = {
		...linked,
		liveOverview: { ...linked.liveOverview, moduleStatus: { ...status, projects: [] } }
	};
	const sanitized = (await linkedOverview(bad)).snapshot?.liveOverview;
	expect(sanitized).toBeDefined();
	expect(sanitized?.moduleStatus).toBeUndefined();
});

test('a second linked computer cannot add a replica to the totals', async () => {
	const answer = await recordedMacAnswer(recordedTracker());
	const status = moduleStatusProjectionFixture('2026-11-29T22:00:00.000Z');
	const reading = { ...answer.liveOverview!, moduleStatus: status };
	const lessComplete = {
		...status,
		asOf: '2026-11-29T22:00:01.000Z',
		projects: status.projects.map((project) => ({ ...project, queueRevisions: [] }))
	};
	const merged = mergeHomeSnapshots([
		{ ...answer, liveOverview: { ...reading, moduleStatus: lessComplete } },
		{ ...answer, liveOverview: reading }
	]);
	expect(merged?.liveOverview?.moduleStatus).toEqual(status);
});

test('rounds sub-tenth ETA hours up to match CLI formatting', () => {
	const status = moduleStatusProjectionFixture('2026-11-29T22:00:00.000Z');
	status.projects[0] = { ...status.projects[0], etaHours: 0.04 };
	const { body } = render(ModuleProgress, { props: { status } });
	expect(body).toContain('0.1 h');
});
