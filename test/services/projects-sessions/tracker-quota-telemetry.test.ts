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

test('telemetry ticks never overlap when an earlier tick is still unwinding', async () => {
	let calls = 0;
	let releaseFirst!: () => void;
	const firstStarted = new Promise<void>((resolve) => {
		releaseFirst = resolve;
	});
	let finishFirst!: () => void;
	const firstBlocked = new Promise<void>((resolve) => {
		finishFirst = resolve;
	});
	const nodes = fleet({
		quotaUsage: () => () => {
			calls++;
			if (calls === 1) releaseFirst();
			return reading('Claude Opus', 10);
		}
	});
	// Hold the peer's resource sampler open on the first tick so tick #1 stays in flight.
	const origSample = nodes.peer.machines.sampleLocal.bind(nodes.peer.machines);
	let samplerCalls = 0;
	nodes.peer.machines.sampleLocal = async (sig) => {
		samplerCalls++;
		if (samplerCalls === 1) {
			releaseFirst();
			await firstBlocked;
		}
		return origSample(sig);
	};
	let tick1: Promise<void> | undefined;
	try {
		const controller = new AbortController();
		tick1 = nodes.peer.telemetry!(controller.signal);
		await firstStarted;
		// Advance clock past 60s so tick #2 would otherwise start a second exchange concurrently.
		nodes.clock.at += 120_000;
		const tick2 = nodes.peer.telemetry!(controller.signal);
		await tick2;
		expect(samplerCalls).toBe(1);
	} finally {
		finishFirst();
		await tick1?.catch(() => undefined);
		nodes.close();
	}
});
