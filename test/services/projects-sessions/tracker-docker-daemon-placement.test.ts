import { expect, test } from 'vitest';
import { expect as verify } from '../../verificationExpect';
import { trackerMachineSample } from '../../../src/services/projects-sessions/tracker-native-runtime-service/trackerFleetSampleSchema';
import { trackerLaunchPlacement } from '../../../src/services/projects-sessions/tracker-machine-service/trackerLaunchPlacement';
import { fixtureNow } from '../../support/trackerLaunchConfigFixture';
import {
	exchangeFleetReport,
	fleet,
	fleetReport,
	hubNode,
	peerNode
} from '../../support/trackerFleetFixture';
import { resourceSample } from '../../support/trackerMachineFixture';

const proofTitle = 'Run live Harness web e2e container proof on dcnuc3';
const nuc = 'dcnuc3';

function dockerCapabilityReport(
	nodes: ReturnType<typeof fleet>,
	node: string,
	{ freeSlots, dockerDaemon }: { freeSlots: number; dockerDaemon?: boolean }
) {
	const report = fleetReport(nodes, node, ['harness'], freeSlots);
	return {
		...report,
		runner: {
			...report.runner,
			automatic_enabled: true,
			capacity: {
				...report.runner.capacity,
				...(dockerDaemon !== undefined ? { capabilities: { dockerDaemon } } : {})
			}
		}
	};
}

test('fleet sample schema preserves runner capabilities.dockerDaemon', () => {
	const at = new Date(fixtureNow).toISOString();
	const parsed = trackerMachineSample.safeParse({
		node: nuc,
		at,
		runner: {
			enabled: true,
			last_tick_at: at,
			last_error: null,
			capacity: {
				freeSlots: 2,
				projects: { harness: { freeGB: 100, freePct: 30 } },
				capabilities: { museKey: true, dockerDaemon: true }
			}
		},
		resources: resourceSample(fixtureNow)
	});
	expect(parsed.success).toBe(true);
	expect(parsed.data?.runner.capacity).toMatchObject({
		capabilities: { museKey: true, dockerDaemon: true }
	});
});

test('placement routes container proofs only to hosts advertising verified dockerDaemon', async () => {
	const nodes = fleet();
	try {
		await nodes.tick();
		const verifiedHost = dockerCapabilityReport(nodes, hubNode, {
			freeSlots: 1,
			dockerDaemon: true
		});
		const deniedHost = dockerCapabilityReport(nodes, peerNode, {
			freeSlots: 19,
			dockerDaemon: false
		});
		await exchangeFleetReport(nodes, verifiedHost);
		await exchangeFleetReport(nodes, deniedHost);
		const view = {
			machines: nodes.hub.machines,
			now: () => nodes.clock.at,
			samples: () => [verifiedHost, deniedHost]
		};
		expect(trackerLaunchPlacement({ title: 'Update README', agent: 'harness' }, view)?.node).toBe(
			peerNode
		);
		expect(trackerLaunchPlacement({ title: proofTitle, agent: 'harness' }, view)?.node).toBe(
			hubNode
		);
		const unverifiedView = {
			...view,
			samples: () => [dockerCapabilityReport(nodes, hubNode, { freeSlots: 1 }), deniedHost]
		};
		expect(
			trackerLaunchPlacement({ title: proofTitle, agent: 'harness' }, unverifiedView)
		).toBeUndefined();
		verify(
			trackerLaunchPlacement({ title: 'Update README', agent: 'harness' }, unverifiedView)?.node
		).toBe(peerNode);
	} finally {
		nodes.close();
	}
});
