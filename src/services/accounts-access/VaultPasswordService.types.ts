// @harness-uid u_a2i76uy6j4
import type { VaultPasswordFillerPort } from '../../adapters/accounts-access/VaultCdpPasswordFillAdapter.types';
import type { VaultPasswordStorePort } from '../../adapters/accounts-access/VaultPasswordBrokerAdapter.types';
import type { VaultPasswordAuditRepository } from '../../repositories/accounts-access/VaultPasswordAuditRepository';
import type { VaultPasswordBackendKind } from '../../repositories/accounts-access/VaultPasswordAuditRepository.types';
import type { VaultPasswordPolicy } from '../../utils/accounts-access/vaultPasswordPolicy.types';

export interface VaultPasswordServiceDeps {
	store: VaultPasswordStorePort;
	filler: VaultPasswordFillerPort;
	audit: VaultPasswordAuditRepository;
}

export interface CreateVaultPasswordInput {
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
	onWaiting?: (info: { referenceId: string; site: string; service: string; mock: boolean }) => void;
}

export interface FillVaultPasswordInput {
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
	onWaiting?: (info: {
		referenceId: string;
		fingerprint?: string;
		site: string;
		service: string;
		mock: boolean;
	}) => void;
}

export interface VaultPasswordReceipt {
	action: 'new-password' | 'fill-password';
	status: 'stored-and-filled' | 'stored' | 'filled';
	handle: string;
	site: string;
	service: string;
	account: string;
	fieldsFilled: number;
	backend: VaultPasswordBackendKind;
	mock: boolean;
	referenceId: string;
	auditId: string;
	time: string;
	policy?: Pick<VaultPasswordPolicy, 'length' | 'symbols' | 'sitePreset'>;
}
