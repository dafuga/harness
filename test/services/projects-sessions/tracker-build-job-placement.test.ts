import { expect, test } from 'vitest';
import { trackerLaunchPlacement } from '../../../src/services/projects-sessions/tracker-machine-service/trackerLaunchPlacement';
import {
	exchangeFleetReport,
	fleet,
	fleetReport,
	hubNode,
	minute,
	peerNode,
	signal
} from '../../support/trackerFleetFixture';

test('places approved build jobs by project, compute and freshness without choosing a session', async () => {
	const nodes = fleet();
	try {
		await nodes.tick();
		const peer = fleetReport(nodes, peerNode, ['harbor']);
		const hub = fleetReport(nodes, hubNode, ['unrelated']);
		await exchangeFleetReport(nodes, peer);
		const view = {
			machines: nodes.hub.machines,
			samples: () => [hub, peer],
			now: () => nodes.clock.at
		};
		const place = (
			reserved = new Map<string, { cores: number; ramGB: number; sessions: number }>()
		) =>
			trackerLaunchPlacement(
				{ project: 'harbor', title: 'Open Chrome to inspect a page' },
				view,
				reserved,
				{ job: 'build' }
			);
		expect(place()).toMatchObject({ node: peerNode, demand: { cores: 5, ramGB: 4 } });
		expect(place(new Map([[peerNode, { cores: 0, ramGB: 100, sessions: 0 }]]))).toBeUndefined();
		expect(place(new Map([[peerNode, { cores: 100, ramGB: 0, sessions: 0 }]]))).toBeUndefined();
		nodes.clock.at += 3 * minute;
		const replacement = fleetReport(nodes, hubNode, ['harbor']);
		Object.assign(hub, replacement);
		await nodes.hub.telemetry!(signal);
		expect(place()).toMatchObject({ node: hubNode });
		expect(nodes.hub.store.database.prepare('SELECT id FROM runs').all()).toEqual([]);
	} finally {
		nodes.close();
	}
});
