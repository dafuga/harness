import { expect, test } from 'vitest';
import { mockDeviceCode, mockDeviceSignIn } from '../../../../test/support/deviceSignInFixture';
import { buildHomeLiveOverview } from '../../../reports/src/lib/projects-sessions/hub-home/homeLiveOverview';
import {
	readHomeDeviceSignIns,
	withHomeDeviceSignIns
} from '../../../reports/src/lib/projects-sessions/hub-home/readHomeDeviceSignIns';
import {
	buildHomeSnapshot,
	noProviders
} from '../../../reports/src/lib/projects-sessions/hub-home/homeTrackerProjection';
import { readTrackerSources } from '../../../reports/src/lib/projects-sessions/project-overview/projectOverviewTracker';
import { parseLinkedHome } from '../../src/routes/api/hub-home/homeLivePayload';
import { parseHomePayload } from '../../src/routes/api/hub-home/homePayload';
import {
	recordedTracker,
	recordedTrackerFetch,
	seedComputerWork
} from '../support/recordedTracker';

test('only linked Home joins validated one-time prompts to the machine, including offline rows', async () => {
	const tracker = recordedTracker();
	seedComputerWork(tracker);
	tracker.machines.find(({ node }) => node === 'dcnuc3')!.status = 'offline';
	const now = Date.parse(tracker.recordedAt);
	const prompt = mockDeviceSignIn(now);
	const fetcher: typeof fetch = async () =>
		Response.json([
			{ node: 'dcnuc3', signIns: [prompt] },
			{ node: 'grok-box', signIns: [{ ...prompt, access_token: 'fixture' }] }
		]);
	const sources = await readTrackerSources(recordedTrackerFetch(tracker), true);
	const waiting = await readHomeDeviceSignIns(fetcher);
	const liveOverview = withHomeDeviceSignIns(buildHomeLiveOverview(sources, now), waiting);
	const stored = buildHomeSnapshot(sources, noProviders, now);
	const wire = JSON.parse(JSON.stringify({ ...stored, liveOverview }));
	const linked = parseLinkedHome(wire);
	if (!('liveOverview' in linked)) throw new Error('Fixture linked Home was rejected');
	expect(linked.liveOverview?.machines.find(({ name }) => name === 'dcnuc3')).toMatchObject({
		status: 'offline',
		signIns: [prompt]
	});
	expect(linked.liveOverview?.machines.find(({ name }) => name === 'grok-box')).not.toHaveProperty(
		'signIns'
	);
	expect(JSON.stringify(parseHomePayload(wire))).not.toContain(mockDeviceCode);
});
