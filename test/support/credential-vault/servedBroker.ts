import { join } from 'node:path';
import { VaultBrokerClientAdapter } from '../../../src/adapters/accounts-access/VaultBrokerClientAdapter';
import { VaultBrokerServerAdapter } from '../../../src/adapters/accounts-access/VaultBrokerServerAdapter';
import { sessionUid, vaultBroker } from './broker';

const open: VaultBrokerServerAdapter[] = [];

/** Close every broker socket a test served. */
export async function closeServedBrokers() {
	await Promise.all(open.splice(0).map((server) => server.close()));
}

/** Serve a synthetic Vault broker on a private socket, with an optional kernel peer uid. */
export async function served<T extends object = Record<never, never>>(
	peer: number | null = sessionUid,
	configure: (fixture: ReturnType<typeof vaultBroker>) => T = () => ({}) as T
) {
	const fixture = vaultBroker();
	const socketPath = join(fixture.state, 'sock', 'broker.sock');
	const extra = configure(fixture);
	const server = new VaultBrokerServerAdapter({
		...fixture,
		...extra,
		socketPath,
		peerUid: () => peer
	});
	open.push(server);
	await server.listen();
	return { ...fixture, ...extra, socketPath, client: new VaultBrokerClientAdapter({ socketPath }) };
}
