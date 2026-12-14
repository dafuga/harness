import { hubFail } from '../../utils/development-tooling/hubJson';
import type { HubRemoteRuntime } from '../../utils/networking-security/hubRemote';
import { RemoteHostValidator } from '../../validators/networking-security/RemoteHostValidator';
import type {
	ReadComputersResult,
	ReadPairingKeyResult,
	RemoteHostsDataModule,
	RemoteOwner
} from './remoteHostsData.types';

const validator = new RemoteHostValidator();

function requireRemote(remote?: HubRemoteRuntime | null): HubRemoteRuntime {
	return remote ?? hubFail('remote-disabled');
}

/** Lists computers linked to the verified owner through the configured relay runtime. */
export async function listComputersData(
	remote: HubRemoteRuntime | null | undefined,
	owner: RemoteOwner,
	accountOnly = false
): Promise<ReadComputersResult> {
	const active = requireRemote(remote);
	return { computers: await active.relay.computers({ id: owner.id }, accountOnly) };
}

/** Unregisters one linked computer owned by the verified owner. */
export async function unregisterComputerData(
	remote: HubRemoteRuntime | null | undefined,
	owner: RemoteOwner,
	hostId: string
): Promise<{ ok: true }> {
	const active = requireRemote(remote);
	return active.relay.unregister({ owner: { id: owner.id }, hostId: validator.hostId(hostId) });
}

/** Reads the pairing key and relay origin for one linked computer owned by the verified owner. */
export async function readPairingKeyData(
	remote: HubRemoteRuntime | null | undefined,
	owner: RemoteOwner,
	hostId: string
): Promise<ReadPairingKeyResult> {
	const active = requireRemote(remote);
	const key = await active.relay.pairingKey({
		owner: { id: owner.id },
		hostId: validator.hostId(hostId)
	});
	return { ...key, origin: active.origin };
}

/** Binds reusable remote-host operations to a verified owner and relay runtime. */
export function remoteHostsData(
	remote: HubRemoteRuntime | null | undefined,
	owner: RemoteOwner
): RemoteHostsDataModule {
	return {
		computers: (accountOnly = false) => listComputersData(remote, owner, accountOnly),
		unregister: (hostId) => unregisterComputerData(remote, owner, hostId),
		pairingKey: (hostId) => readPairingKeyData(remote, owner, hostId)
	};
}
