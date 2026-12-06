// @harness-uid u_syfrxqlw4n
export interface VaultPasswordPolicy {
	length: number;
	symbols: boolean;
	exclude: string;
	sitePreset?: string;
}

export interface VaultPasswordPolicyInput {
	site: string;
	length?: number;
	symbols?: boolean;
	exclude?: string;
}

export interface VaultHandleParts {
	handle: string;
	domain: string;
	account: string;
}

export interface VaultSiteTarget {
	domain: string;
	service: string;
}
