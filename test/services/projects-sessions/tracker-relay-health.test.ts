import { test } from 'vitest';
import { expect } from '../../verificationExpect';
import {
	relayDownAlertKind,
	trackerRelayHealth
} from '../../../src/services/projects-sessions/tracker-native-runtime-service/trackerRelayHealth';
import {
	clearStaleListener,
	trackerRelayPort
} from '../../../src/services/projects-sessions/tracker-native-runtime-service/trackerRelayPort';
import type {
	TrackerRelayConfig,
	TrackerRelayPort,
	TrackerRelayRun
} from '../../../src/services/projects-sessions/tracker-native-runtime-service/trackerRelayHealth.types';

const minute = 60_000;
const nuc: TrackerRelayConfig = {
	node: 'dcnuc3',
	label: 'local.harness.tracker-nuc-relay',
	sshConfig: '/tmp/nuc.conf',
	host: 'dcnuc3',
	port: 7701
};
const mb2: TrackerRelayConfig = { ...nuc, node: 'mb2', label: 'local.harness.tracker-mb2-relay' };

function harness(relays: TrackerRelayConfig[]) {
	let clock = 0;
	const dead = new Set<string>();
	const restarted: string[] = [];
	const port: TrackerRelayPort = {
		probe: async ({ node }) => !dead.has(node),
		restart: async ({ node }) => {
			restarted.push(node);
			dead.delete(node);
		}
	};
	const monitor = trackerRelayHealth(relays, port, () => clock);
	const tick = async () => {
		await monitor.check(new AbortController().signal);
		clock += minute;
	};
	return { dead, restarted, monitor, tick, now: () => clock };
}

test('a dead forward restarts only after two failed minutes, and healthy relays are left alone', async () => {
	const { dead, restarted, tick } = harness([nuc, mb2]);
	await tick();
	dead.add('dcnuc3');
	await tick();
	expect(restarted).toEqual([]);
	await tick();
	expect(restarted).toEqual(['dcnuc3']);
});

test('a forward that stays dead raises its own relay-down alert after three minutes', async () => {
	const { monitor, restarted, tick, dead } = harness([nuc, mb2]);
	// Simulated dead forward whose restart does not help (stale listener keeps it down).
	const stuck = trackerRelayHealth(
		[mb2],
		{ probe: async () => false, restart: async () => void restarted.push('mb2') },
		() => clockOf()
	);
	let clock = 0;
	const clockOf = () => clock;
	for (; clock <= 5 * minute; clock += minute) await stuck.check(new AbortController().signal);
	expect(restarted.length).toBeGreaterThanOrEqual(2);
	const [alert] = stuck.alerts();
	expect(alert?.kind).toBe(relayDownAlertKind);
	expect(alert?.reason).toContain('MB2 relay down');
	expect(monitor.alerts()).toEqual([]);
	dead.clear();
	await tick();
	expect(monitor.alerts()).toEqual([]);
});

test('recovery clears the alert and probes are throttled to one a minute', async () => {
	let probes = 0;
	let healthy = false;
	let clock = 0;
	const monitor = trackerRelayHealth(
		[nuc],
		{
			probe: async () => (probes++, healthy),
			restart: async () => undefined
		},
		() => clock
	);
	const signal = new AbortController().signal;
	await monitor.check(signal);
	clock += 10_000;
	await monitor.check(signal);
	expect(probes).toBe(1);
	for (clock = minute; clock <= 6 * minute; clock += minute) await monitor.check(signal);
	expect(monitor.alerts()).toHaveLength(1);
	healthy = true;
	clock += minute;
	await monitor.check(signal);
	expect(monitor.alerts()).toEqual([]);
});

test('the real port probes from the spoke, clears only sshd listeners, then kickstarts the relay', async () => {
	const calls: string[][] = [];
	let code = '000';
	const run: TrackerRelayRun = async (file, args) => {
		calls.push([file, ...args]);
		return { stdout: file === '/usr/bin/ssh' ? code : '' };
	};
	const port = trackerRelayPort(501, run);
	const signal = new AbortController().signal;
	expect(await port.probe(nuc, signal)).toBe(false);
	code = '401';
	expect(await port.probe(nuc, signal)).toBe(true);
	calls.length = 0;
	await port.restart(nuc, signal);
	expect(calls[0]?.at(-1)).toBe(clearStaleListener(7701));
	expect(calls[0]?.at(-1)).toContain('*sshd*) kill');
	expect(calls[1]).toEqual([
		'/bin/launchctl',
		'kickstart',
		'-k',
		'gui/501/local.harness.tracker-nuc-relay'
	]);
});
