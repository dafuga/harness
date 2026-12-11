// @harness-uid u_ja4366trbn
import {
	MYTHOS_KEY_MAX_AGE_DAYS,
	MYTHOS_ORG_ID,
	MYTHOS_WORKSPACE_ID,
	type MythosKeyReceipt
} from '../../adapters/execution-runtimes/MythosSecretStoreAdapter';
import { ExpectedCliError } from '../../core/development-tooling/errors';
import type {
	MythosKeyRotationDeps,
	MythosProvisionedKey,
	MythosRotationOptions,
	MythosRotationResult
} from './MythosKeyRotationService.types';

const DEFAULT_RENEW_BEFORE_MS = 48 * 60 * 60 * 1000;
const SEVEN_DAYS_MS = MYTHOS_KEY_MAX_AGE_DAYS * 24 * 60 * 60 * 1000;

/** Rotates 7-day Mythos workspace keys before expiry, verifies readback over CA VPN, then revokes old keys. */
export class MythosKeyRotationService {
	constructor(private readonly deps: MythosKeyRotationDeps) {}

	isRotationDue(
		receipt: MythosKeyReceipt | null,
		nowMs: number = Date.now(),
		renewBeforeMs: number = DEFAULT_RENEW_BEFORE_MS
	): boolean {
		if (!receipt || !this.deps.store.hasApiKey()) return true;
		if (receipt.recoveryPending) return true;
		const expiresAtMs = Date.parse(receipt.expiresAt);
		if (!Number.isFinite(expiresAtMs)) return true;
		return expiresAtMs - nowMs <= renewBeforeMs;
	}

	async rotate(options: MythosRotationOptions = {}): Promise<MythosRotationResult> {
		const nowMs = (this.deps.now ?? Date.now)();
		const existing = this.deps.store.readReceipt();
		if (!options.force && !this.isRotationDue(existing, nowMs, options.renewBeforeMs)) {
			return {
				status: 'skipped',
				reason: 'Key is valid and outside renewal window.',
				receipt: existing
			};
		}
		const { containerCountry } = await this.deps.verifyCanadaExit();
		if (containerCountry !== 'CA') {
			throw new ExpectedCliError('Refusing Mythos key rotation outside Canada VPN.');
		}
		const keyName =
			options.keyName ?? `mythos-runner-${new Date(nowMs).toISOString().slice(0, 10)}`;
		const created = await this.deps.provisionKey({ workspaceId: MYTHOS_WORKSPACE_ID, keyName });
		const keyHint = this.deps.store.setApiKey(created.secret);
		created.secret = '';
		const receipt = this.writeProvisional(existing, created, keyHint, nowMs);
		const verified = await this.verifyStoredKey();
		return { status: 'rotated', receipt: await this.finalize(receipt, verified.country) };
	}

	private writeProvisional(
		existing: MythosKeyReceipt | null,
		created: MythosProvisionedKey,
		keyHint: string,
		nowMs: number
	): MythosKeyReceipt {
		const createdIso = created.createdAt ?? new Date(nowMs).toISOString();
		const expiresIso = created.expiresAt ?? new Date(nowMs + SEVEN_DAYS_MS).toISOString();
		const previousKeyId =
			existing?.keyId && existing.keyId !== created.keyId ? existing.keyId : undefined;
		return this.deps.store.writeReceipt({
			workspaceId: MYTHOS_WORKSPACE_ID,
			orgId: MYTHOS_ORG_ID,
			keyId: created.keyId,
			keyHint,
			createdAt: createdIso,
			expiresAt: expiresIso,
			rotatedAt: existing ? createdIso : undefined,
			previousKeyId,
			recoveryPending: previousKeyId ? `Pending revocation for ${previousKeyId}` : undefined
		});
	}

	private async verifyStoredKey(): Promise<{ country: string }> {
		const readBack = this.deps.store.getApiKey();
		if (!readBack)
			throw new ExpectedCliError('Stored Mythos API key failed secret-store readback.');
		const verified = await this.deps.verifyApiKey(readBack);
		if (!verified.ok || verified.country !== 'CA') {
			throw new ExpectedCliError('New Mythos API key failed CA VPN readback; old key kept active.');
		}
		return verified;
	}

	private async finalize(receipt: MythosKeyReceipt, country: string): Promise<MythosKeyReceipt> {
		const nowIso = () => new Date((this.deps.now ?? Date.now)()).toISOString();
		const next: MythosKeyReceipt = {
			...receipt,
			lastVerifiedAt: nowIso(),
			lastVerifiedCountry: country,
			recoveryPending: undefined
		};
		if (receipt.previousKeyId) {
			await this.deps.revokeKey(receipt.previousKeyId);
			next.previousRevokedAt = nowIso();
		}
		return this.deps.store.writeReceipt(next);
	}
}
