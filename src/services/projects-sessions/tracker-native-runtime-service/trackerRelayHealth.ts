// @harness-uid u_xvkvfukw3p
// @harness-uid u_relayhealth1
import type { TrackerWatchdogAlert } from './trackerHostWatchdog.types';
import type { TrackerRelayConfig, TrackerRelayPort } from './trackerRelayHealth.types';

export const relayDownAlertKind = 'relay-down';
const probeInterval = 60_000;
const failuresBeforeRestart = 2;
const downGrace = 3 * 60_000;

interface RelayState {
	failures: number;
	downSince: number | null;
	lastRestartAt: number | null;
	restarts: number;
}

/**
 * End-to-end relay check. A live ssh process is not proof the forward carries traffic,
 * so each relay is asked for the hub through its own tunnel. Two misses in a row restart it.
 */
export function trackerRelayHealth(
	relays: readonly TrackerRelayConfig[],
	port: TrackerRelayPort,
	now: () => number
) {
	const states = new Map<string, RelayState>();
	let lastRun = Number.NEGATIVE_INFINITY;
	const stateOf = (node: string) => {
		const found = states.get(node);
		if (found) return found;
		const fresh = { failures: 0, downSince: null, lastRestartAt: null, restarts: 0 };
		states.set(node, fresh);
		return fresh as RelayState;
	};
	return {
		async check(signal: AbortSignal): Promise<void> {
			if (now() - lastRun < probeInterval) return;
			lastRun = now();
			// Relays are independent: one dead computer must not delay the other's repair.
			await Promise.all(relays.map((relay) => checkOne(relay, stateOf(relay.node), signal)));
		},
		/** A relay that stayed dead past the grace period, as its own alert (not scheduler-stale). */
		alerts(): TrackerWatchdogAlert[] {
			return relays.flatMap((relay) => {
				const { downSince, restarts } = stateOf(relay.node);
				if (downSince === null || now() - downSince <= downGrace) return [];
				return [relayAlert(relay, downSince, restarts)];
			});
		}
	};

	async function checkOne(relay: TrackerRelayConfig, state: RelayState, signal: AbortSignal) {
		const healthy = await port.probe(relay, signal).catch(() => false);
		if (signal.aborted) return;
		if (healthy) {
			state.failures = 0;
			state.downSince = null;
			return;
		}
		state.failures += 1;
		state.downSince ??= now();
		if (state.failures < failuresBeforeRestart) return;
		state.failures = 0;
		state.restarts += 1;
		state.lastRestartAt = now();
		await port.restart(relay, signal).catch(() => undefined);
	}
}

function relayAlert(relay: TrackerRelayConfig, downSince: number, restarts: number) {
	return {
		id: `${relay.node}:${relayDownAlertKind}:${downSince}`,
		item_id: 'relay',
		host: relay.node,
		kind: relayDownAlertKind,
		identity: String(downSince),
		reason: `${relay.node.toUpperCase()} relay down since ${new Date(downSince).toISOString()}: the sync forward ${relay.label} does not reach the hub (${restarts} restart${restarts === 1 ? '' : 's'} tried). Check the relay LaunchAgent and the listener on the remote computer.`,
		at: downSince + downGrace
	};
}
