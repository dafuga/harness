export interface VaultRequestView {
	id: string;
	who: string;
	what: string;
	duration?: string;
	expiresAt?: number;
	broker?: string;
	accountLabel?: string;
	reason?: string;
	mode?: string;
	status?: string;
	code?: string;
}
