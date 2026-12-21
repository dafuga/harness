// @harness-uid u_r7qgepnoax
import type { RemoteCheckTarget } from './trackerLandingRemote.types';

// Keep stale callers inert. Unit placement belongs to the unit peer.
export function remoteCheckScript(_target: RemoteCheckTarget) {
	return "echo 'retired: use harness test units' >&2; exit 1";
}
export function remoteCancelScript(target: RemoteCheckTarget) {
	return remoteCheckScript(target);
}
