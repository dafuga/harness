import type { StoredRemoteKeys } from '../../../packages/remote/src/models/networking-security/RemoteSecure.types';

/** The identity file's name in the executor's private state folder. */
export const viewerRelayFile = 'viewer-relay.json';

/** A phone, tablet or computer the iPhone Vault let watch the private browser. */
export interface PrivateBrowserRelayDevice {
	deviceId: string;
	deviceKey: string;
	name: string;
	/** Raised by every new approval, so an earlier connection of the same device is void. */
	generation: number;
	approvedAt: string;
}

export interface PrivateBrowserRelayState {
	hostId: string;
	keys: StoredRemoteKeys;
	credential: string;
	devices: PrivateBrowserRelayDevice[];
	/** Taken back here, and not yet confirmed by the relay. */
	revoked: string[];
}

/** What a signed-in person hands to the Hub. None of it is secret. */
export interface PrivateBrowserRelayRegistration {
	hostId: string;
	hostKey: string;
	credentialHash: string;
}
