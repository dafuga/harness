// @harness-uid u_xae3zy5tmz
import { randomBytes } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { ExpectedCliError } from '../../core/development-tooling/errors';
import { assertVaultMockAllowed } from '../../utils/accounts-access/vaultPasswordPolicy';
import type {
	MockVaultFailureMode,
	MockVaultPasswordStoreConfig,
	MockVaultStoredRecord
} from './MockVaultPasswordStoreAdapter.types';
import type {
	VaultPasswordRetrieveRequest,
	VaultPasswordRetrieveResult,
	VaultPasswordStorePort,
	VaultPasswordStoreReceipt,
	VaultPasswordStoreRequest
} from './VaultPasswordBrokerAdapter.types';

/**
 * Deterministic, network-free mock Vault store for tests and local development.
 * Enforces the production guard in its constructor and keys entries by canonical handle (site + account).
 */
export class MockVaultPasswordStoreAdapter implements VaultPasswordStorePort {
	readonly backend = 'mock' as const;
	readonly mock = true;
	private readonly records = new Map<string, MockVaultStoredRecord>();
	private readonly storeFile?: string;
	private readonly failureMode?: MockVaultFailureMode;

	constructor(config: MockVaultPasswordStoreConfig = {}) {
		assertVaultMockAllowed(true, config.env);
		this.storeFile = config.storeFile;
		this.failureMode = config.failureMode;
		if (this.storeFile) this.loadFromFile(this.storeFile);
	}

	async storePassword(input: VaultPasswordStoreRequest): Promise<VaultPasswordStoreReceipt> {
		this.assertNotFailing('store', input.service);
		const exists = this.records.has(input.handle);
		if (exists && !input.update) {
			throw new ExpectedCliError(
				`[MOCK] Vault entry ${input.handle} already exists. Pass --update to replace it.`
			);
		}
		if (!exists && input.update) {
			throw new ExpectedCliError(
				`[MOCK] Vault entry ${input.handle} does not exist. Omit --update to create it.`
			);
		}
		const referenceId = 'mock-' + randomBytes(8).toString('hex');
		input.onWaiting?.({ referenceId, site: input.site, service: input.service, mock: true });
		this.records.set(input.handle, {
			handle: input.handle,
			site: input.site,
			service: input.service,
			account: input.account,
			passwordB64: input.password.toString('base64'),
			updatedAt: new Date().toISOString()
		});
		if (this.storeFile) this.saveToFile(this.storeFile);
		return { referenceId, backend: 'mock', mock: true };
	}

	async retrievePassword(
		input: VaultPasswordRetrieveRequest
	): Promise<VaultPasswordRetrieveResult> {
		this.assertNotFailing('retrieve', input.service);
		const entry = this.records.get(input.handle);
		if (entry?.site !== input.site || entry.account !== input.account) {
			throw new ExpectedCliError(`[MOCK] Vault entry not found for ${input.handle}.`);
		}
		const referenceId = 'mock-' + randomBytes(8).toString('hex');
		input.onWaiting?.({ referenceId, site: input.site, service: input.service, mock: true });
		return {
			password: Buffer.from(entry.passwordB64, 'base64'),
			referenceId,
			backend: 'mock',
			mock: true
		};
	}

	/** Test helper: checks whether a handle exists without exposing its secret value. */
	hasHandle(handle: string): boolean {
		return this.records.has(handle);
	}

	private assertNotFailing(op: 'store' | 'retrieve', service: string): void {
		if (!this.failureMode) return;
		const messages: Record<MockVaultFailureMode, string> = {
			denied: `[MOCK] Phone approval denied for ${service}.`,
			'already-exists': `[MOCK] Vault entry ${service} already exists.`,
			'missing-entry': `[MOCK] Vault entry ${service} does not exist.`,
			expired: `[MOCK] Vault ${op} request expired before approval.`,
			unavailable: '[MOCK] Vault broker is unavailable.'
		};
		throw new ExpectedCliError(messages[this.failureMode]);
	}

	private loadFromFile(filePath: string): void {
		try {
			const parsed = JSON.parse(readFileSync(filePath, 'utf8')) as MockVaultStoredRecord[];
			for (const row of parsed) this.records.set(row.handle, row);
		} catch (error) {
			if ((error as { code?: string }).code !== 'ENOENT') {
				throw new ExpectedCliError('[MOCK] Could not read mock Vault store file.');
			}
		}
	}

	private saveToFile(filePath: string): void {
		mkdirSync(dirname(filePath), { recursive: true, mode: 0o700 });
		writeFileSync(filePath, JSON.stringify([...this.records.values()], null, 2), { mode: 0o600 });
	}
}
