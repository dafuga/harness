// @harness-uid u_wouv36sjdb
import type {
	VaultPasswordBrokerConfig,
	VaultPasswordRetrieveRequest,
	VaultPasswordRetrieveResult,
	VaultPasswordStorePort,
	VaultPasswordStoreReceipt,
	VaultPasswordStoreRequest
} from './VaultPasswordBrokerAdapter.types';
import { retrieveBrokerPassword } from './vault-password-broker-adapter/vaultBrokerRetrieve';
import { storeBrokerPassword } from './vault-password-broker-adapter/vaultBrokerStore';

/**
 * Integrates Harness Vault password operations with the live Credential Broker Unix socket
 * using CB-VAULT-ADD-V1 (store) and CB-DEVICE-V1 sealed X25519 delivery (retrieve).
 */
export class VaultPasswordBrokerAdapter implements VaultPasswordStorePort {
	readonly backend = 'broker' as const;
	readonly mock = false;

	constructor(private readonly config: VaultPasswordBrokerConfig) {}

	storePassword(input: VaultPasswordStoreRequest): Promise<VaultPasswordStoreReceipt> {
		return storeBrokerPassword(this.config, input);
	}

	retrievePassword(input: VaultPasswordRetrieveRequest): Promise<VaultPasswordRetrieveResult> {
		return retrieveBrokerPassword(this.config, input);
	}
}
