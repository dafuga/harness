// @harness-uid u_543575go7m
export interface VaultCdpFillTarget {
	browser: string;
	site: string;
	fill: string;
	confirmFill?: string;
	autoConfirm?: boolean;
	target?: string;
}

export interface VaultCdpPreflightResult {
	targetId: string;
	hostname: string;
	fieldCount: number;
	hasConfirmField: boolean;
}

export interface VaultCdpFillResult {
	targetId: string;
	hostname: string;
	fieldsFilled: number;
}

export interface VaultPasswordFillerPort {
	preflight(options: VaultCdpFillTarget): Promise<VaultCdpPreflightResult>;
	fill(options: VaultCdpFillTarget, password: Buffer): Promise<VaultCdpFillResult>;
}

export interface CdpTargetDescriptor {
	id: string;
	type: string;
	url: string;
	webSocketDebuggerUrl?: string;
}
