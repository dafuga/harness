import { expect, test } from 'vitest';
import { trackerQuotaUsageResponse } from '../../../src/services/projects-sessions/tracker-node-service/trackerQuotaUsageResponse';
import type { QuotaUsageReading } from '../../../src/utils/projects-sessions/trackerQuotaUsage.types';
import { fleet, hubNode, peerNode } from '../../support/trackerFleetFixture';

function reading(model: string, tokens: number): QuotaUsageReading {
	const window = {
		models: [{ model, tokens, weight: tokens, unpricedTokens: 0 }],
		consumers: [{ session: 'abc234', itemId: 'c0nxdq', tokens, weight: tokens, unpricedTokens: 0 }]
	};
	return { at: Date.parse('2026-11-26T12:00:00Z'), sources: ['claude'], hour: window, day: window };
}

test('each computer reports its quota counts over signed telemetry to every computer', async () => {
	const nodes = fleet({
		quotaUsage:
			(_runs, { node }) =>
			() =>
				node === hubNode ? reading('Claude Opus', 10) : reading('Codex Sol', 20)
	});
	try {
		await nodes.tick();
		for (const runtime of [nodes.hub, nodes.peer]) {
			const { reports } = await trackerQuotaUsageResponse(runtime.fleetSamples!()).json();
			expect(
				Object.fromEntries(
					reports.map((entry: { node: string; usage: QuotaUsageReading }) => [
						entry.node,
						entry.usage.hour.models[0].model
					])
				)
			).toEqual({ [hubNode]: 'Claude Opus', [peerNode]: 'Codex Sol' });
		}
	} finally {
		nodes.close();
	}
});

test('a malformed quota reading is dropped without dropping the computer report', async () => {
	const nodes = fleet({ quotaUsage: () => () => ({ at: -1 }) as QuotaUsageReading });
	try {
		await nodes.tick();
		const samples = nodes.hub.fleetSamples!();
		expect(samples).toEqual(expect.arrayContaining([expect.objectContaining({ node: peerNode })]));
		expect(await trackerQuotaUsageResponse(samples).json()).toEqual({ reports: [] });
	} finally {
		nodes.close();
	}
});
