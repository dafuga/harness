// @harness-uid u_jlz4cb2ofb
import type { DeviceSignInRecord } from '../../../../../../src/utils/projects-sessions/trackerDeviceSignIn.types';
import type { HomeLiveOverview } from '$reports/lib/projects-sessions/hub-home/homeLive.types';

export type WaitingDeviceSignIn = Extract<DeviceSignInRecord, { state: 'waiting' }>;

export interface HomeLoginRequest {
	node: string;
	request: WaitingDeviceSignIn;
}

export function homeLoginRequests(
	live: HomeLiveOverview | undefined,
	now: number,
	itemOnly = true
) {
	return (live?.machines ?? []).flatMap(({ name: node, signIns }) =>
		(signIns ?? []).flatMap((request) =>
			request.state === 'waiting' &&
			(!itemOnly || request.itemId) &&
			Date.parse(request.expiresAt) > now
				? [{ node, request }]
				: []
		)
	);
}
