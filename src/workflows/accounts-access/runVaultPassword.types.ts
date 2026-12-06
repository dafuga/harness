// @harness-uid u_pzdivcmswk
import type { MockVaultFailureMode } from '../../adapters/accounts-access/MockVaultPasswordStoreAdapter.types';
import type { VaultPasswordFillerPort } from '../../adapters/accounts-access/VaultCdpPasswordFillAdapter.types';
import type { VaultPasswordStorePort } from '../../adapters/accounts-access/VaultPasswordBrokerAdapter.types';

export interface VaultPasswordRuntimeOptions {
	mock?: boolean;
	mockStore?: string;
	mockFailure?: MockVaultFailureMode;
	auditDir?: string;
	brokerSocket?: string;
	brokerOrigin?: string;
	devicesFile?: string;
	env?: Record<string, string | undefined>;
	storeOverride?: VaultPasswordStorePort;
	fillerOverride?: VaultPasswordFillerPort;
	onStatus?: (message: string) => void;
}

export interface RunNewVaultPasswordOptions extends VaultPasswordRuntimeOptions {
	site: string;
	account: string;
	service?: string;
	length?: number;
	symbols?: boolean;
	exclude?: string;
	fill?: string;
	confirmFill?: string;
	autoConfirm?: boolean;
	browser?: string;
	target?: string;
	update?: boolean;
	item?: string;
	actor?: string;
	signal?: AbortSignal;
}

export interface RunFillVaultPasswordOptions extends VaultPasswordRuntimeOptions {
	handle?: string;
	site?: string;
	account?: string;
	service?: string;
	action?: string;
	fill: string;
	confirmFill?: string;
	browser: string;
	target?: string;
	item?: string;
	actor?: string;
	reason?: string;
	signal?: AbortSignal;
}
