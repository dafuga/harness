export type ModelPolicyReceiptStatus = 'applied' | 'rejected' | 'unconfirmed';

/** The published table a computer should have received. */
export interface ExpectedModelPolicyDelivery {
	version: number;
	hash: string;
	operation: string;
	node: string;
	generation?: number;
}

/** What a computer says it did with that table. The signature travels beside it. */
export interface ModelPolicyReceiptFields extends ExpectedModelPolicyDelivery {
	status: ModelPolicyReceiptStatus;
}

export interface ModelPolicyReceiptCheck {
	/** True only when the receipt matches and the computer applied the table. */
	ok: boolean;
	state: ModelPolicyReceiptStatus;
	status: 200 | 400 | 401 | 409;
	error?: string;
	version?: number;
	hash?: string;
	/** True when the receipt matches, whatever the computer did with the table. */
	verified: boolean;
}

/** The latest receipt of one computer, as the status reply lists it. */
export interface ModelPolicyReceiptReport {
	node: string;
	version: number;
	state: ModelPolicyReceiptStatus;
	would_accept: boolean;
	reason: string | null;
	received_at: number;
}
