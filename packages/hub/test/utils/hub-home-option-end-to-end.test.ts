import { expect, test } from 'vitest';
import { deliverHomeChat } from '../../../desktop/src/lib/development-tooling/desktop-initialization/tracker-overview-publisher/homeTrackerChat';
import { listHomeAgents } from '../../../reports/src/lib/projects-sessions/hub-home/homeDirectAgents';
import { chatInput, parseHomePayload } from '../../src/routes/api/hub-home/homePayload';
import { askedAgent, liveTracker, options } from '../support/liveTracker';

test('a flag with options reaches the Hub, and a tap answers it on the Tracker by Daniel via Hub', async () => {
	const tracker = liveTracker();
	try {
		const home = await askedAgent(tracker);
		const parsed = parseHomePayload(JSON.parse(JSON.stringify(home)));
		// The asking project is not a user-controlled session, so it is an ask, not an agent.
		const listed = listHomeAgents(parsed.agents);
		expect(listed.agents).toEqual([]);
		const agent = listed.asks[0];
		expect(agent).toMatchObject({ question: 'Ship the synthetic release?', options });
		const tap = chatInput.parse({
			id: crypto.randomUUID(),
			agentId: agent.id,
			itemId: agent.itemId,
			kind: 'answer',
			question: agent.question,
			text: 'Ship it',
			option: 1
		});
		const receipt = await deliverHomeChat(tap, home, tracker.fetcher);
		expect(receipt.status).toBe('sent');
		const answered = tracker.items.get('asked1');
		expect(answered).toMatchObject({
			needs_daniel: false,
			answer: 'Ship it',
			answer_option: 1,
			answered_by: 'Daniel via Hub'
		});
		expect(answered?.answered_at).toBeTruthy();
	} finally {
		tracker.close();
	}
});

test('a deploy ask is refused until the tap is confirmed, then it is answered', async () => {
	const tracker = liveTracker();
	try {
		const home = await askedAgent(tracker, 'deploy');
		expect(listHomeAgents(home.agents).asks[0]).toMatchObject({ confirm: 'deploy' });
		const base = {
			id: crypto.randomUUID(),
			agentId: home.agents[0].id,
			itemId: 'asked1',
			kind: 'answer' as const,
			question: 'Ship the synthetic release?',
			text: 'Ship it',
			option: 1
		};
		expect((await deliverHomeChat(base, home, tracker.fetcher)).status).toBe('refused');
		expect(tracker.items.get('asked1')).toMatchObject({ needs_daniel: true, answer: null });
		const confirmed = { ...base, confirmed: true as const };
		expect((await deliverHomeChat(confirmed, home, tracker.fetcher)).status).toBe('sent');
		expect(tracker.items.get('asked1')).toMatchObject({ needs_daniel: false, answer_option: 1 });
	} finally {
		tracker.close();
	}
});
