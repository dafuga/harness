import type { Actor } from 'collaboration';
import type { RemoteHostSummary } from '../../../../../remote/src/models/networking-security/RemoteRelay.types';

export interface ReadComputersResult {
	computers: RemoteHostSummary[];
}

export interface ReadPairingKeyResult {
	hostId: string;
	hostKey: string;
	origin: string;
}

export interface RemoteHostsDataModule {
	computers(accountOnly?: boolean): Promise<ReadComputersResult>;
	unregister(hostId: string): Promise<{ ok: true }>;
	pairingKey(hostId: string): Promise<ReadPairingKeyResult>;
}

export type RemoteOwner = Pick<Actor, 'id'>;
