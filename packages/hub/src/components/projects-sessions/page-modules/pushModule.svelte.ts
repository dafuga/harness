import { webPushContract } from '../../../../../../src/utils/projects-sessions/webPushContract';
import {
	forgetHubPush,
	readHubPush,
	turnOffHubPush,
	turnOnHubPush
} from '../../../lib/networking-security/hubPush';
import type {
	HubPushReading,
	HubPushSettings
} from '../../../lib/networking-security/hubPush.types';
import type { BrowserApi } from '../../../utils/browserApi';

/** Notifications of this browser: its permission, its subscription and the saved quiet hours. */
export function pushModule(api: BrowserApi) {
	let reading = $state<HubPushReading | null>(null);
	const current = () => {
		if (!reading) throw Error('Notifications are not available.');
		return reading;
	};
	return {
		/** Null until read, and for an account that is offered no notifications. */
		get device() {
			return reading?.device ?? null;
		},
		get quiet() {
			return reading?.settings.quiet ?? null;
		},
		/** The window to describe while nothing has been read. */
		get hours() {
			return reading?.settings.quiet ?? webPushContract.defaultQuietHours;
		},
		start() {
			void readHubPush(api).then(
				(next) => (reading = next),
				() => {}
			);
		},
		async turnOn() {
			reading = await turnOnHubPush(api, current().settings);
		},
		async turnOff() {
			reading = await turnOffHubPush(api);
		},
		/** Takes the settings the Hub returned after the page saved them. */
		adopt(settings: HubPushSettings) {
			reading = { ...current(), settings };
		},
		/** Signing out goes ahead even when the Hub cannot be told. */
		forget: () => forgetHubPush(api).catch(() => {})
	};
}
