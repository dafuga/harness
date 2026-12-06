// @harness-uid u_tidumdi3fu
export interface VaultNewPasswordCliOptions {
	site: string;
	account: string;
	service?: string;
	length?: string;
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
	auditDir?: string;
	brokerSocket?: string;
	brokerOrigin?: string;
	devices?: string;
	mock?: boolean;
	mockStore?: string;
}

export interface VaultFillPasswordCliOptions {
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
	auditDir?: string;
	brokerSocket?: string;
	brokerOrigin?: string;
	devices?: string;
	mock?: boolean;
	mockStore?: string;
}
