// @harness-uid u_wzb5yxnpvg
export type VaultPasswordAuditAction = 'new-password' | 'fill-password';

export type VaultPasswordAuditOutcome = 'stored-and-filled' | 'stored' | 'filled' | 'failed';

export type VaultPasswordBackendKind = 'broker' | 'mock';

export interface VaultPasswordAuditInput {
	action: VaultPasswordAuditAction;
	outcome: VaultPasswordAuditOutcome;
	actor: string;
	item: string;
	site: string;
	service: string;
	account: string;
	handle: string;
	backend: VaultPasswordBackendKind;
	mock: boolean;
	fieldsFilled: number;
	policyLength?: number;
	policySymbols?: boolean;
	referenceId?: string;
	errorCode?: string;
}

export interface VaultPasswordAuditEntry extends VaultPasswordAuditInput {
	id: string;
	time: string;
}
