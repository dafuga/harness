// @harness-uid u_oj3xh23hz5
import { deviceLoginIntent } from '../../../../../../../src/utils/projects-sessions/trackerDeviceSignIn';
import { trackerRequest } from '../macTrackerRequest';

/** Relay one fixed provider intent through the Mac's local Tracker. */
export async function startHomeDeviceLogin(input: unknown): Promise<boolean> {
	const intent = deviceLoginIntent.safeParse(input).data;
	if (!intent) return false;
	try {
		const response = await trackerRequest('/device-sign-ins/start', {
			method: 'POST',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify(intent)
		});
		if (!response.ok) {
			await response.body?.cancel();
			return false;
		}
		const result = (await response.json()) as { queued?: boolean };
		return result.queued === true;
	} catch {
		return false;
	}
}
