// @harness-uid u_wouv36sjdb
import type { z } from 'zod';

export interface VaultPasswordStoreRequest {
	site: string;
	service: string;
	account: string;
	handle: string;
	password: Buffer;
	update?: boolean;
	signal?: AbortSignal;
	onWaiting?: (info: { referenceId: string; site: string; service: string; mock: boolean }) => void;
}

export interface VaultPasswordStoreReceipt {
	referenceId: string;
	backend: 'broker' | 'mock';
	mock: boolean;
}

export interface VaultPasswordRetrieveRequest {
	site: string;
	service: string;
	account: string;
	handle: string;
	action: string;
	item: string;
	session: string;
	reason: string;
	signal?: AbortSignal;
	onWaiting?: (info: {
		referenceId: string;
		fingerprint?: string;
		site: string;
		service: string;
		mock: boolean;
	}) => void;
}

export interface VaultPasswordRetrieveResult {
	password: Buffer;
	referenceId: string;
	backend: 'broker' | 'mock';
	mock: boolean;
}

export interface VaultPasswordStorePort {
	readonly backend: 'broker' | 'mock';
	readonly mock: boolean;
	storePassword(input: VaultPasswordStoreRequest): Promise<VaultPasswordStoreReceipt>;
	retrievePassword(input: VaultPasswordRetrieveRequest): Promise<VaultPasswordRetrieveResult>;
}

export interface VaultPasswordBrokerConfig {
	socketPath: string;
	origin: string;
	devicesFile: string;
	command?: { executable: string; args: string[] };
	pollIntervalMs?: number;
	now?: () => number;
}

export interface VaultAddBinding {
	origin: string;
	addId: string;
	recipientDeviceId: string;
	importKeyFingerprint: string;
	service: string;
	domain: string;
	expiresAt: number;
	operation?: 'update';
}

export interface VaultAddBox {
	senderPublicKey: string;
	salt: string;
	ciphertext: string;
}

export interface VaultPinnedDevice {
	id: string;
	role: 'approver' | 'recovery';
	signingKey: string;
}

/** JSON-compatible value sent over the credential-broker socket. */
export type VaultBrokerPayloadValue = string | number | boolean | null | undefined | object;

/** One JSON POST over the credential-broker owner-only Unix socket. */
export interface VaultBrokerSocketCall<T> {
	socketPath: string;
	endpoint: string;
	payload: Record<string, VaultBrokerPayloadValue>;
	schema: z.ZodType<T>;
	signal?: AbortSignal;
}
