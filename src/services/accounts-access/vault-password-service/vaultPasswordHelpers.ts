// @harness-uid u_7aqhlnj6u5
import { ExpectedCliError } from '../../../core/development-tooling/errors';
import {
	formatVaultHandle,
	normalizeVaultAccount,
	parseVaultHandle,
	resolveVaultSite
} from '../../../utils/accounts-access/vaultPasswordPolicy';
import type { VaultPasswordPolicy } from '../../../utils/accounts-access/vaultPasswordPolicy.types';
import type {
	CreateVaultPasswordInput,
	FillVaultPasswordInput,
	VaultPasswordReceipt,
	VaultPasswordServiceDeps
} from '../VaultPasswordService.types';

export interface ResolvedVaultIdentity {
	domain: string;
	service: string;
	account: string;
	handle: string;
}

export function resolveCreateIdentity(input: CreateVaultPasswordInput): ResolvedVaultIdentity {
	const { domain, service } = resolveVaultSite(input.site, input.service);
	const account = normalizeVaultAccount(input.account);
	return { domain, service, account, handle: formatVaultHandle(domain, account) };
}

export function resolveFillIdentity(input: FillVaultPasswordInput): ResolvedVaultIdentity {
	if (input.handle) {
		const parts = parseVaultHandle(input.handle);
		const { domain, service } = resolveVaultSite(parts.domain, input.service);
		return { domain, service, account: parts.account, handle: parts.handle };
	}
	if (!input.site || !input.account) {
		throw new ExpectedCliError(
			'Provide --handle vault://<site>/<account> or both --site and --account.'
		);
	}
	const { domain, service } = resolveVaultSite(input.site, input.service);
	const account = normalizeVaultAccount(input.account);
	return { domain, service, account, handle: formatVaultHandle(domain, account) };
}

export function buildCreateFillTarget(domain: string, input: CreateVaultPasswordInput) {
	if (!input.fill) return undefined;
	if (!input.browser) {
		throw new ExpectedCliError('--browser <cdp-endpoint> is required when --fill is provided.');
	}
	return {
		browser: input.browser,
		site: domain,
		fill: input.fill,
		confirmFill: input.confirmFill,
		autoConfirm: input.autoConfirm ?? true,
		target: input.target
	};
}

export function buildExistingFillTarget(domain: string, input: FillVaultPasswordInput) {
	return {
		browser: input.browser,
		site: domain,
		fill: input.fill,
		confirmFill: input.confirmFill,
		autoConfirm: false,
		target: input.target
	};
}

export function buildStoreInput(
	id: ResolvedVaultIdentity,
	input: CreateVaultPasswordInput,
	password: Buffer
) {
	return {
		site: id.domain,
		service: id.service,
		account: id.account,
		handle: id.handle,
		password,
		update: input.update,
		signal: input.signal,
		onWaiting: input.onWaiting
	};
}

export function buildRetrieveInput(id: ResolvedVaultIdentity, input: FillVaultPasswordInput) {
	return {
		site: id.domain,
		service: id.service,
		account: id.account,
		handle: id.handle,
		action: input.action ?? 'chrome-fill',
		item: input.item ?? 'none',
		session: input.actor ?? 'harness-vault',
		reason: input.reason ?? `Fill saved password for ${id.domain}.`,
		signal: input.signal,
		onWaiting: input.onWaiting
	};
}

export function recordVaultSuccess(
	deps: VaultPasswordServiceDeps,
	action: 'new-password' | 'fill-password',
	id: ResolvedVaultIdentity,
	ctx: {
		status: 'stored-and-filled' | 'stored' | 'filled';
		meta: { actor?: string; item?: string };
		fieldsFilled: number;
		referenceId: string;
		policy?: VaultPasswordPolicy;
	}
): VaultPasswordReceipt {
	const entry = deps.audit.append({
		action,
		outcome: ctx.status,
		actor: ctx.meta.actor ?? 'harness-cli',
		item: ctx.meta.item ?? 'none',
		site: id.domain,
		service: id.service,
		account: id.account,
		handle: id.handle,
		backend: deps.store.backend,
		mock: deps.store.mock,
		fieldsFilled: ctx.fieldsFilled,
		policyLength: ctx.policy?.length,
		policySymbols: ctx.policy?.symbols,
		referenceId: ctx.referenceId
	});
	const policy = ctx.policy && {
		length: ctx.policy.length,
		symbols: ctx.policy.symbols,
		sitePreset: ctx.policy.sitePreset
	};
	return {
		action,
		status: ctx.status,
		handle: id.handle,
		site: id.domain,
		service: id.service,
		account: id.account,
		fieldsFilled: ctx.fieldsFilled,
		backend: deps.store.backend,
		mock: deps.store.mock,
		referenceId: ctx.referenceId,
		auditId: entry.id,
		time: entry.time,
		...(policy ? { policy } : {})
	};
}

export function recordVaultFailure(
	deps: VaultPasswordServiceDeps,
	action: 'new-password' | 'fill-password',
	id: ResolvedVaultIdentity,
	ctx: {
		meta: { actor?: string; item?: string };
		policy?: VaultPasswordPolicy;
		referenceId?: string;
		errorCode: string;
	}
): void {
	deps.audit.append({
		action,
		outcome: 'failed',
		actor: ctx.meta.actor ?? 'harness-cli',
		item: ctx.meta.item ?? 'none',
		site: id.domain,
		service: id.service,
		account: id.account,
		handle: id.handle,
		backend: deps.store.backend,
		mock: deps.store.mock,
		fieldsFilled: 0,
		policyLength: ctx.policy?.length,
		policySymbols: ctx.policy?.symbols,
		referenceId: ctx.referenceId,
		errorCode: ctx.errorCode
	});
}
