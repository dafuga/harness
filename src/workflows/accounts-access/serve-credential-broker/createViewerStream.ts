import { join } from 'node:path';
import { RelaySocketAdapter } from '../../../../packages/desktop/src/adapters/networking-security/RelaySocketAdapter';
import { LightBrowserViewAdapter } from '../../../adapters/execution-runtimes/LightBrowserViewAdapter';
import { PrivateBrowserRelayRepository } from '../../../repositories/execution-runtimes/PrivateBrowserRelayRepository';
import { viewerRelayFile } from '../../../repositories/execution-runtimes/PrivateBrowserRelayRepository.types';
import { PrivateBrowserSwitchRepository } from '../../../repositories/execution-runtimes/PrivateBrowserSwitchRepository';
import { PrivateBrowserFallbackService } from '../../../services/execution-runtimes/PrivateBrowserFallbackService';
import { PrivateBrowserRelayService } from '../../../services/execution-runtimes/PrivateBrowserRelayService';
import { PrivateBrowserStreamService } from '../../../services/execution-runtimes/PrivateBrowserStreamService';
import { PrivateBrowserSwitchService } from '../../../services/execution-runtimes/PrivateBrowserSwitchService';
import type { PrivateBrowserViewers } from '../serveCredentialBroker.types';
import type { SwitchingParts, ViewerStream, ViewerStreamParts } from './createViewerStream.types';
import { viewerSessionOf, watchedView } from './viewerSessionOf';

/**
 * Joins the open browser, the gate and the locked profile to the sealed relay. It dials out only
 * after `start`, and only as the identity that the install step created.
 */
export async function createViewerStream(
	{ origin, name, browser }: PrivateBrowserViewers,
	{ gate, profile, state }: ViewerStreamParts
): Promise<ViewerStream> {
	const devices = PrivateBrowserRelayRepository.open(join(state, viewerRelayFile));
	const identity = await devices.identity();
	const page = new LightBrowserViewAdapter({ connect: () => browser.view() });
	const view = watchedView(page, () => void profile.status());
	const { session, ask, opened, begin, facts } = viewerSessionOf({ gate, profile, browser });
	const { switcher, fallback } = switching({ gate, profile, state }, { browser, view, ask });
	const approved = (deviceId: string) => devices.device(deviceId) !== undefined;
	const stream = new PrivateBrowserStreamService({ gate, view, switcher, session, approved });
	const sockets = new RelaySocketAdapter();
	let registered = true;
	const relay = new PrivateBrowserRelayService({
		identity,
		name,
		origin,
		devices,
		stream,
		facts,
		open: (url, headers) => sockets.open(url, headers),
		unlinked: () => (registered = false)
	});
	const connection = () => (relay.online ? 'online' : 'offline');
	return {
		start: () => relay.start(),
		approve: (code) => relay.approve(code),
		release: () => stream.release(),
		opened: () => {
			opened();
			stream.opened();
			fallback.reset();
		},
		agent: {
			begin,
			ask,
			afterRead: () => void fallback.check(),
			state: () => (registered ? connection() : 'unregistered')
		},
		cardFormGuard: page.cardFormGuard(),
		close: async () => {
			await relay.close();
			await stream.close();
		},
		disconnect: () => page.close()
	};
}

/** Opening the page another way: by the person in control, or by Harness itself. */
function switching(
	{ gate, profile, state }: ViewerStreamParts,
	{ browser, view, ask }: SwitchingParts
): { switcher: PrivateBrowserSwitchService; fallback: PrivateBrowserFallbackService } {
	const records = new PrivateBrowserSwitchRepository(join(state, 'private-browser-switches.jsonl'));
	const switcher = new PrivateBrowserSwitchService({
		gate,
		approval: profile,
		reopen: (signal) => browser.reopen(signal),
		record: (entry) => records.append(entry)
	});
	const fallback = new PrivateBrowserFallbackService({
		browser: () => browser.browser(),
		view,
		switcher,
		ask
	});
	return { switcher, fallback };
}
