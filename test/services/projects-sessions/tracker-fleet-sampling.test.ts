import { expect, test, vi } from 'vitest';
import { call, fleet, hubNode, minute, peerNode, signal } from '../../support/trackerFleetFixture';
import { resourceSample } from '../../support/trackerMachineFixture';

test('a hub that cannot sample itself still reports its launcher and its peers', async () => {
	vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
	const stalled = Promise.withResolvers<ReturnType<typeof resourceSample>>();
	const nodes = fleet({
		machineSampler: {
			sample: vi
				.fn(async (at: number) => resourceSample(at))
				.mockRejectedValueOnce(new Error('fixture sampler failure'))
				.mockReturnValueOnce(stalled.promise)
		}
	});
	let tick: Promise<void> | undefined;
	try {
		await nodes.hub.telemetry!(signal);
		expect(nodes.hub.fleetSamples!()).toMatchObject([{ node: hubNode }]);
		await nodes.peer.telemetry!(signal);
		const { data } = await call(nodes.hub, ['machines']);
		expect(data.find(({ node }: { node: string }) => node === peerNode)).toBeDefined();

		nodes.clock.at += minute;
		const oldAt = nodes.clock.at;
		const finished = vi.fn();
		tick = nodes.hub.telemetry!(signal).then(finished, finished);
		await vi.advanceTimersByTimeAsync(80_000);
		expect(finished, 'a hanging sampler must release the telemetry tick').toHaveBeenCalledOnce();
		nodes.clock.at += 2 * minute;
		await nodes.hub.telemetry!(signal);
		stalled.resolve(resourceSample(oldAt));
		await tick;
		expect(nodes.hub.machines.history(hubNode, 1).map(({ at }) => at)).toEqual([
			new Date(nodes.clock.at).toISOString()
		]);
	} finally {
		stalled.resolve(resourceSample(nodes.clock.at));
		await tick;
		nodes.close();
		vi.useRealTimers();
	}
});
