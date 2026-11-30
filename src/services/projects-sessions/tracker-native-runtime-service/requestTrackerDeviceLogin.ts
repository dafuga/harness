// @harness-uid u_qnk65iavn3
import { trackerFleetNodes } from '../../agents-providers/tracker-dispatcher-service/launchEligibility';
import {
	deviceLoginIntent,
	trackerDeviceLoginIntentMs
} from '../../../utils/projects-sessions/trackerDeviceSignIn';
import type { DeviceLoginIntent } from '../../../utils/projects-sessions/trackerDeviceSignIn.types';
import { trackerDeviceLoginQueue } from '../../../utils/projects-sessions/trackerDeviceLoginQueue';
import { createTrackerSpokeRequester } from '../TrackerSpokeSyncService';
import type { TrackerNativeRuntimeService } from '../TrackerNativeRuntimeService';
import type { TrackerNativeRuntimeOptions } from '../TrackerNativeRuntimeService.types';
import { trackerMachineSample } from './trackerFleetSampleSchema';

export const trackerDeviceLoginPath = '/sync/device-login-start';

export function requestTrackerDeviceLogin(
	runtime: Pick<TrackerNativeRuntimeService, 'deviceSignIns' | 'fleetSamples' | 'store' | 'now'>,
	options: TrackerNativeRuntimeOptions
) {
	const { node, role, links, deviceLoginLifetime } = options;
	const queue = trackerDeviceLoginQueue(runtime.now);
	const link = links?.find((entry) => (entry.link ?? 'hub') === 'hub' && entry.nodeScoped);

	function request(input: unknown): boolean {
		const intent = deviceLoginIntent.safeParse(input).data;
		if (!intent || !validTrackerDeviceLogin(intent, runtime.now())) return false;
		if (intent.node === node && deviceLoginLifetime)
			return runtime.deviceSignIns.begin(intent, deviceLoginLifetime);
		return role === 'hub' && fleetCanStart(runtime, intent) && queue.request(intent);
	}

	return {
		offers: queue.offers,
		request,
		async fromLocal(intent: DeviceLoginIntent, signal: AbortSignal) {
			if (intent.node === node || role === 'hub') return request(intent);
			if (!link || !validTrackerDeviceLogin(intent, runtime.now())) return false;
			const send = createTrackerSpokeRequester({
				...link,
				store: runtime.store,
				transport: (message) => link.transport(message, signal)
			});
			const response = await send(
				{
					method: 'POST',
					pathAndQuery: trackerDeviceLoginPath,
					body: JSON.stringify(intent)
				},
				5_000
			).catch(() => null);
			return Boolean(
				response && typeof response === 'object' && 'queued' in response && response.queued === true
			);
		}
	};
}

function validTrackerDeviceLogin(intent: DeviceLoginIntent, now: number) {
	const remaining = Date.parse(intent.expiresAt) - now;
	return (
		trackerFleetNodes.includes(intent.node) &&
		remaining > 0 &&
		remaining <= trackerDeviceLoginIntentMs + 5_000
	);
}

function fleetCanStart(
	{ fleetSamples, now }: Pick<TrackerNativeRuntimeService, 'fleetSamples' | 'now'>,
	{ node, provider }: DeviceLoginIntent
) {
	const sample = (fleetSamples?.() ?? [])
		.map((raw) => trackerMachineSample.safeParse(raw).data)
		.find((entry) => entry?.node === node);
	const reading = sample?.device_providers?.find((entry) => entry.provider === provider);
	return Boolean(
		reading?.canStart &&
		reading.status === 'missing' &&
		Math.abs(now() - Date.parse(reading.checkedAt)) <= trackerDeviceLoginIntentMs
	);
}
