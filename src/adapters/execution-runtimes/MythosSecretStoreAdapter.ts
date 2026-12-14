// @harness-uid u_i3twsuitdr
import { homedir } from 'node:os';
import { join } from 'node:path';
import { z } from 'zod';
import { ExpectedCliError } from '../../core/development-tooling/errors';
import { createKeychainDriver, defaultKeychainSource } from './mythos-secret-store/keychainStore';
import {
	createPrivateFileDriver,
	readPrivateFile,
	writePrivateFile
} from './mythos-secret-store/privateFileStore';
import type {
	MythosKeyReceipt,
	MythosNordVpnCredentials,
	MythosSecretBackendDriver,
	MythosSecretStoreAdapterConfig
} from './MythosSecretStoreAdapter.types';

export const MYTHOS_ORG_ID = '2e31626c-a1b3-44d0-b9f3-36f36b614516';
export const MYTHOS_WORKSPACE_ID = 'wrkspc_01BPM7RuQsepoerUaab8vQPh';
export const MYTHOS_MODEL = 'claude-mythos-5-2';
export const MYTHOS_KEY_MAX_AGE_DAYS = 7;

const SERVICE_API_KEY = 'harness.mythos.anthropic-api-key';
const SERVICE_NORDVPN = 'harness.mythos.nordvpn';

const apiKeyPattern = /^sk-ant-(?!admin)[A-Za-z0-9_-]{20,}$/u;

const nordSchema = z
	.object({
		openvpnUser: z.string().min(1).max(256).optional(),
		openvpnPassword: z.string().min(1).max(256).optional(),
		wireguardPrivateKey: z.string().min(1).max(256).optional()
	})
	.refine(
		(val) => Boolean(val.openvpnUser && val.openvpnPassword) || Boolean(val.wireguardPrivateKey),
		'NordVPN credentials require openvpnUser/openvpnPassword or wireguardPrivateKey.'
	);

const receiptSchema = z.object({
	workspaceId: z.string().min(1),
	orgId: z.string().min(1),
	keyId: z.string().min(1),
	keyHint: z.string().min(1),
	createdAt: z.string().datetime(),
	expiresAt: z.string().datetime(),
	rotatedAt: z.string().datetime().optional(),
	lastVerifiedAt: z.string().datetime().optional(),
	lastVerifiedCountry: z.string().optional(),
	previousKeyId: z.string().optional(),
	previousRevokedAt: z.string().datetime().optional(),
	recoveryPending: z.string().optional()
});

/** Secret store adapter for Mythos API keys, NordVPN credentials, and non-secret key receipts. */
export class MythosSecretStoreAdapter {
	readonly stateDir: string;
	private readonly driver: MythosSecretBackendDriver;

	constructor(config: MythosSecretStoreAdapterConfig = {}) {
		this.stateDir = config.stateDir ?? join(homedir(), '.harness', 'mythos');
		const backend =
			config.backend ??
			(config.stateDir !== undefined || process.platform !== 'darwin'
				? 'private-file'
				: 'keychain');
		this.driver =
			backend === 'keychain'
				? createKeychainDriver(
						config.keychainBinary ?? join(this.stateDir, 'bin', 'mythos-keychain'),
						config.swiftSource ?? defaultKeychainSource()
					)
				: createPrivateFileDriver(join(this.stateDir, 'secrets'));
	}

	setApiKey(apiKey: string): string {
		const trimmed = apiKey.trim();
		if (!apiKeyPattern.test(trimmed)) {
			throw new ExpectedCliError('Invalid Anthropic workspace API key format.');
		}
		this.driver.set(SERVICE_API_KEY, MYTHOS_WORKSPACE_ID, trimmed);
		return keyHintOf(trimmed);
	}

	getApiKey(): string | null {
		const value = this.driver.get(SERVICE_API_KEY, MYTHOS_WORKSPACE_ID);
		if (value === null) return null;
		const trimmed = value.trim();
		if (!apiKeyPattern.test(trimmed)) {
			throw new ExpectedCliError('Stored Mythos API key failed format validation.');
		}
		return trimmed;
	}

	hasApiKey(): boolean {
		return this.driver.has(SERVICE_API_KEY, MYTHOS_WORKSPACE_ID);
	}

	setNordVpnCredentials(creds: MythosNordVpnCredentials): void {
		const parsed = nordSchema.parse(creds);
		this.driver.set(SERVICE_NORDVPN, 'canada', JSON.stringify(parsed));
	}

	getNordVpnCredentials(): MythosNordVpnCredentials | null {
		const raw = this.driver.get(SERVICE_NORDVPN, 'canada');
		if (raw === null) return null;
		return nordSchema.parse(JSON.parse(raw));
	}

	hasNordVpnCredentials(): boolean {
		return this.driver.has(SERVICE_NORDVPN, 'canada');
	}

	readReceipt(): MythosKeyReceipt | null {
		const raw = readPrivateFile(join(this.stateDir, 'receipt.json'), 16 * 1024);
		if (raw === null) return null;
		return receiptSchema.parse(JSON.parse(raw));
	}

	writeReceipt(receipt: MythosKeyReceipt): MythosKeyReceipt {
		const parsed = receiptSchema.parse(receipt);
		writePrivateFile(join(this.stateDir, 'receipt.json'), JSON.stringify(parsed, null, 2) + '\n');
		return parsed;
	}
}

export function keyHintOf(apiKey: string): string {
	return `sk-ant-...${apiKey.slice(-4)}`;
}

export type {
	MythosKeyReceipt,
	MythosNordVpnCredentials,
	MythosSecretStoreAdapterConfig
} from './MythosSecretStoreAdapter.types';
