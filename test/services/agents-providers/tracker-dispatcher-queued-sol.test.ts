import { expect, test } from 'vitest';
import { automaticQueueHold } from '../../../src/services/projects-sessions/tracker-native-runtime-service/trackerQueueAdmission';
import { redirectTrackerRung } from '../../../src/utils/agents-providers/redirectTrackerRung';
import {
	dispatcherFixture,
	primary,
	sampleId,
	sampleToken,
	started
} from '../../support/trackerDispatcherFixture';

test('rewrites a queued, unstarted gpt-6.1-sol run to gpt-6.2-sol before it starts', async () => {
	const fixture = dispatcherFixture({
		policy: {
			pickModel: () => ({
				rung: { id: 'sol', cli: 'codex', model: 'gpt-6.1-sol', effort: 'high' },
				kind: 'coding',
				reason: 'queued before the model change'
			})
		}
	});
	await fixture.service.request(sampleId, { source: 'manual', token: sampleToken });
	const start = started(await fixture.service.claim(sampleId, sampleToken));
	expect(start.selection).toMatchObject({ model: 'gpt-6.2-sol', intelligence: 'high' });
	expect(fixture.runs()).toMatchObject([{ model: 'gpt-6.2-sol' }]);
});

test('admits a cached media launch for Sonnet before checking provider capacity', () => {
	const now = Date.parse('2026-11-28T12:00:00Z');
	const scheduledPick = {
		rung: { id: 'sol', cli: 'codex', model: 'gpt-6.2-sol', effort: 'high' },
		kind: 'feature',
		reason: 'old scheduled pick'
	} as const;
	const { item, policy } = dispatcherFixture({
		item: {
			title: 'Record a checkout QA walkthrough',
			launch: {
				source: 'automatic',
				token: sampleToken,
				target: primary,
				scheduledPick
			}
		},
		policy: {
			admit: (_item, _intent, rung) => (rung?.cli === 'claude' ? null : 'Codex is held'),
			redirectPick: (item, choice) => redirectTrackerRung(item, choice, { now })
		}
	});
	// A scheduler candidate carries the token and target; the current snapshot owns the pick.
	const intent = { source: 'automatic', token: sampleToken, target: primary } as const;
	expect(automaticQueueHold(item(), { policy, intent, now })).toBeNull();
	expect(
		automaticQueueHold(item(), { policy, intent: { ...intent, scheduledPick }, now })
	).toBeNull();
});
