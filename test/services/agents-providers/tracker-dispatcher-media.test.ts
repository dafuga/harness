import { expect, test } from 'vitest';
import { pickTrackerModel } from '../../../src/utils/agents-providers/pickTrackerModel';
import { redirectTrackerRung } from '../../../src/utils/agents-providers/redirectTrackerRung';
import { retryTrackerModel } from '../../../src/utils/agents-providers/retryTrackerModel';
import {
	dispatcherFixture,
	primary,
	recorded,
	reserveFixture,
	sampleId,
	sampleToken
} from '../../support/trackerDispatcherFixture';

const options = { now: Date.parse('2026-11-28T12:00:00Z') };
const policy = {
	pickModel: (item: Parameters<typeof pickTrackerModel>[0]) => pickTrackerModel(item, options),
	retryModel: (
		item: Parameters<typeof retryTrackerModel>[0],
		run: Parameters<typeof retryTrackerModel>[1]
	) => retryTrackerModel(item, run, options),
	redirectPick: (
		item: Parameters<typeof redirectTrackerRung>[0],
		rung: Parameters<typeof redirectTrackerRung>[1]
	) => redirectTrackerRung(item, rung, options)
};
const title = 'Record a checkout QA walkthrough';
const oldRung = { id: 'sol', cli: 'codex', model: 'gpt-6.2-sol', effort: 'high' } as const;
const model = 'claude-sonnet-5-5';
const start = {
	status: 'start',
	selection: { provider: 'claude', model, intelligence: 'medium' },
	run: { cli: 'claude', model, effort: 'medium' }
};

test('rechecks a scheduled pick when the dispatcher claims it', async () => {
	const { service } = dispatcherFixture({
		policy,
		item: {
			title,
			launch: {
				source: 'automatic',
				target: primary,
				token: sampleToken,
				scheduledPick: { rung: oldRung, kind: 'feature', reason: 'legacy selection' }
			}
		}
	});
	expect(await service.claim(sampleId, sampleToken)).toMatchObject(start);
});

test('rechecks an older queued retry before reserving a provider', async () => {
	const fixture = dispatcherFixture({ policy, item: { model: 'sol:high' } });
	const { run } = await reserveFixture(fixture);
	const { retry } = recorded(
		await fixture.service.record(sampleId, run, { type: 'startup-failed', reason: 'fixture' })
	);
	expect(retry).toMatchObject({ model: oldRung.model, state: 'queued' });
	fixture.changeItem({ title });
	expect(await fixture.service.prepare(sampleId, retry!)).toMatchObject(start);
	expect(fixture.runs()[1]).toMatchObject(start.run);
});

test('replaces an unsafe handoff before publishing the recovery run', async () => {
	const { service, runs } = dispatcherFixture({ policy, item: { title, status: 'in_progress' } });
	expect(
		await service.request(sampleId, {
			source: 'recovery',
			token: sampleToken,
			expectedAuto: null,
			rung: oldRung
		})
	).toMatchObject({
		status: 'requested',
		intent: { scheduledPick: { rung: { model } } }
	});
	expect(runs()[0]).toMatchObject(start.run);
	expect(await service.prepare(sampleId, runs()[0])).toMatchObject(start);
});
