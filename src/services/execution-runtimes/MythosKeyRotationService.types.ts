// @harness-uid u_ja4366trbn
import type {
	MythosKeyReceipt,
	MythosSecretStoreAdapter
} from '../../adapters/execution-runtimes/MythosSecretStoreAdapter';

export interface MythosProvisionedKey {
	keyId: string;
	secret: string;
	createdAt?: string;
	expiresAt?: string;
}

export interface MythosKeyRotationDeps {
	store: MythosSecretStoreAdapter;
	verifyCanadaExit: () => Promise<{ containerCountry: string; hostCountry?: string }>;
	provisionKey: (input: { workspaceId: string; keyName: string }) => Promise<MythosProvisionedKey>;
	verifyApiKey: (apiKey: string) => Promise<{ ok: boolean; country: string; status: number }>;
	revokeKey: (keyId: string) => Promise<void>;
	now?: () => number;
}

export interface MythosRotationOptions {
	force?: boolean;
	renewBeforeMs?: number;
	keyName?: string;
}

export interface MythosRotationResult {
	status: 'rotated' | 'skipped';
	reason?: string;
	receipt: MythosKeyReceipt | null;
}
