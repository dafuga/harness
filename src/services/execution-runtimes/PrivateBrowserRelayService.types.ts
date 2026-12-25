import type { RelayLinkOptions } from '../../../packages/desktop/src/services/networking-security/remote-host-service/relay-link-service/RelayLinkService.types';
import type { BrowserFacts } from '../../../packages/remote/src/models/networking-security/RemoteBrowser.types';
import type { RemoteKeyPair } from '../../../packages/remote/src/models/networking-security/RemoteSecure.types';
import type { PrivateBrowserRelayRepository } from '../../repositories/execution-runtimes/PrivateBrowserRelayRepository';
import type { PrivateBrowserStreamService } from './PrivateBrowserStreamService';

export interface PrivateBrowserRelayConfig extends Pick<
	RelayLinkOptions,
	'open' | 'origin' | 'retryMs'
> {
	identity: { hostId: string; credential: string; keys: RemoteKeyPair };
	/** What a viewer calls this computer. */
	name: string;
	devices: Pick<
		PrivateBrowserRelayRepository,
		'device' | 'keep' | 'forget' | 'revoke' | 'owed' | 'settle'
	>;
	stream: PrivateBrowserStreamService;
	/** What the owner's list may say. The relay and the Hub can read it. */
	facts(): BrowserFacts;
	/** How long a shown code may be typed. Two minutes unless set. */
	codeMs?: number;
	/** The relay no longer accepts this computer. It must be registered again. */
	unlinked?(): void;
}
