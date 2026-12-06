// @harness-uid u_i3twsuitdr
export type MythosSecretBackend = 'keychain' | 'private-file';

export interface MythosSecretStoreAdapterConfig {
	name?: string;
	stateDir?: string;
	backend?: MythosSecretBackend;
	keychainBinary?: string;
	swiftSource?: string;
}

export interface MythosNordVpnCredentials {
	openvpnUser?: string;
	openvpnPassword?: string;
	wireguardPrivateKey?: string;
}

export interface MythosKeyReceipt {
	workspaceId: string;
	orgId: string;
	keyId: string;
	keyHint: string;
	createdAt: string;
	expiresAt: string;
	rotatedAt?: string;
	lastVerifiedAt?: string;
	lastVerifiedCountry?: string;
	previousKeyId?: string;
	previousRevokedAt?: string;
	recoveryPending?: string;
}

export interface MythosSecretBackendDriver {
	set(service: string, account: string, secret: string): void;
	get(service: string, account: string): string | null;
	has(service: string, account: string): boolean;
	delete(service: string, account: string): void;
}
