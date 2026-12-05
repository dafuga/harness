// @harness-uid u_a2i76uy6j4
import { ExpectedCliError } from '../../core/development-tooling/errors';
import {
	generateStrongPassword,
	vaultPasswordPolicy
} from '../../utils/accounts-access/vaultPasswordPolicy';
import type {
	CreateVaultPasswordInput,
	FillVaultPasswordInput,
	VaultPasswordReceipt,
	VaultPasswordServiceDeps
} from './VaultPasswordService.types';
import {
	buildCreateFillTarget,
	buildExistingFillTarget,
	buildRetrieveInput,
	buildStoreInput,
	recordVaultFailure,
	recordVaultSuccess,
	resolveCreateIdentity,
	resolveFillIdentity
} from './vault-password-service/vaultPasswordHelpers';

/**
 * Orchestrates blind password generation, Vault storage/retrieval, script-only CDP filling,
 * memory zeroing, and secret-free audit recording. Never returns password values.
 */
export class VaultPasswordService {
	constructor(private readonly deps: VaultPasswordServiceDeps) {}

	async createAndFill(input: CreateVaultPasswordInput): Promise<VaultPasswordReceipt> {
		const id = resolveCreateIdentity(input);
		const policy = vaultPasswordPolicy({
			site: id.domain,
			length: input.length,
			symbols: input.symbols,
			exclude: input.exclude
		});
		const fillTarget = buildCreateFillTarget(id.domain, input);
		if (fillTarget) await this.deps.filler.preflight(fillTarget);
		const password = generateStrongPassword(policy);
		let referenceId: string | undefined;
		try {
			const stored = await this.deps.store.storePassword(buildStoreInput(id, input, password));
			referenceId = stored.referenceId;
			const filled = fillTarget ? await this.deps.filler.fill(fillTarget, password) : undefined;
			return recordVaultSuccess(this.deps, 'new-password', id, {
				status: fillTarget ? 'stored-and-filled' : 'stored',
				meta: input,
				fieldsFilled: filled?.fieldsFilled ?? 0,
				referenceId,
				policy
			});
		} catch (error) {
			recordVaultFailure(this.deps, 'new-password', id, {
				meta: input,
				policy,
				referenceId,
				errorCode: classifyVaultError(error)
			});
			throw error;
		} finally {
			password.fill(0);
		}
	}

	async fillExisting(input: FillVaultPasswordInput): Promise<VaultPasswordReceipt> {
		const id = resolveFillIdentity(input);
		const fillTarget = buildExistingFillTarget(id.domain, input);
		await this.deps.filler.preflight(fillTarget);
		let password: Buffer | undefined;
		let referenceId: string | undefined;
		try {
			const retrieved = await this.deps.store.retrievePassword(buildRetrieveInput(id, input));
			password = retrieved.password;
			referenceId = retrieved.referenceId;
			const filled = await this.deps.filler.fill(fillTarget, password);
			return recordVaultSuccess(this.deps, 'fill-password', id, {
				status: 'filled',
				meta: input,
				fieldsFilled: filled.fieldsFilled,
				referenceId
			});
		} catch (error) {
			recordVaultFailure(this.deps, 'fill-password', id, {
				meta: input,
				referenceId,
				errorCode: classifyVaultError(error)
			});
			throw error;
		} finally {
			password?.fill(0);
		}
	}
}

function classifyVaultError(error: unknown): string {
	if (error instanceof ExpectedCliError) return 'expected-cli-error';
	if (error instanceof Error && error.name) return error.name.slice(0, 64);
	return 'unknown-error';
}
