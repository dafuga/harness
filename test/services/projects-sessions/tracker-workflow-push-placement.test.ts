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

const workflowTitle = 'GitHub checks: update .github/workflows/harness-verify.yml concurrency';
const sourceOnlyTitle = 'Fix src/workflows/verification-evidence/runVerify.ts output';
const nuc = 'dcnuc3';

function workflowCapabilityReport(
	nodes: ReturnType<typeof fleet>,
	node: string,
	{
		freeSlots,
		repo = 'dafuga/harness',
		workflowPush
	}: {
		freeSlots: number;
		repo?: string;
		workflowPush?: Record<string, { state: 'authorized' | 'denied' | 'unknown'; identity: string }>;
	}
) {
	const report = fleetReport(nodes, node, ['harness'], freeSlots);
	return {
		...report,
		runner: {
			...report.runner,
			automatic_enabled: true,
			capacity: {
				...report.runner.capacity,
				projects: {
					harness: { ...report.runner.capacity.projects.harness, ...(repo ? { repo } : {}) }
				},
				...(workflowPush !== undefined ? { capabilities: { workflowPush } } : {})
			}
		}
	};
}

test('fleet sample schema preserves runner project repo and capabilities.workflowPush', () => {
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
				projects: { harness: { freeGB: 100, freePct: 30, repo: 'dafuga/harness' } },
				capabilities: {
					workflowPush: {
						'dafuga/harness': { state: 'denied', identity: 'harness-dcnuc3[bot]' }
					}
				}
			}
		},
		resources: resourceSample(fixtureNow)
	});
	expect(parsed.success).toBe(true);
	expect(parsed.data?.runner.capacity).toMatchObject({
		projects: { harness: { repo: 'dafuga/harness' } },
		capabilities: {
			workflowPush: { 'dafuga/harness': { state: 'denied', identity: 'harness-dcnuc3[bot]' } }
		}
	});
});

test('placement routes workflow-file changes to authorized runners and skips App-denied hosts', async () => {
	const nodes = fleet();
	try {
		await nodes.tick();
		const authorizedHost = workflowCapabilityReport(nodes, hubNode, {
			freeSlots: 1,
			workflowPush: { 'dafuga/harness': { state: 'authorized', identity: 'dafuga' } }
		});
		const appDeniedNuc = workflowCapabilityReport(nodes, peerNode, {
			freeSlots: 19,
			workflowPush: { 'dafuga/harness': { state: 'denied', identity: 'harness-dcnuc3[bot]' } }
		});
		await exchangeFleetReport(nodes, authorizedHost);
		await exchangeFleetReport(nodes, appDeniedNuc);
		const view = {
			machines: nodes.hub.machines,
			now: () => nodes.clock.at,
			samples: () => [authorizedHost, appDeniedNuc]
		};
		expect(trackerLaunchPlacement({ title: sourceOnlyTitle, agent: 'harness' }, view)?.node).toBe(
			peerNode
		);
		expect(trackerLaunchPlacement({ title: workflowTitle, agent: 'harness' }, view)?.node).toBe(
			hubNode
		);
	} finally {
		nodes.close();
	}
});

test('placement fails closed for unknown capability or wrong repo while source-only proceeds', async () => {
	const nodes = fleet();
	try {
		await nodes.tick();
		const appDeniedNuc = workflowCapabilityReport(nodes, peerNode, {
			freeSlots: 19,
			workflowPush: { 'dafuga/harness': { state: 'denied', identity: 'harness-dcnuc3[bot]' } }
		});
		const unknownHost = workflowCapabilityReport(nodes, hubNode, {
			freeSlots: 1,
			workflowPush: { 'dafuga/harness': { state: 'unknown', identity: 'unknown' } }
		});
		await exchangeFleetReport(nodes, unknownHost);
		await exchangeFleetReport(nodes, appDeniedNuc);
		const unknownView = {
			machines: nodes.hub.machines,
			now: () => nodes.clock.at,
			samples: () => [unknownHost, appDeniedNuc]
		};
		expect(
			trackerLaunchPlacement({ title: workflowTitle, agent: 'harness' }, unknownView)
		).toBeUndefined();
		const wrongRepoView = {
			...unknownView,
			samples: () => [
				workflowCapabilityReport(nodes, hubNode, {
					freeSlots: 1,
					workflowPush: { 'dafuga/other-repo': { state: 'authorized', identity: 'dafuga' } }
				}),
				appDeniedNuc
			]
		};
		expect(
			trackerLaunchPlacement({ title: workflowTitle, agent: 'harness' }, wrongRepoView)
		).toBeUndefined();
		verify(
			trackerLaunchPlacement({ title: sourceOnlyTitle, agent: 'harness' }, unknownView)?.node
		).toBe(peerNode);
	} finally {
		nodes.close();
	}
});
