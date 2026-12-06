// @harness-uid u_kw7hf3onif
export type SharedPrimitiveRole =
	| 'card-frame'
	| 'dialog-frame'
	| 'action-button'
	| 'icon-button'
	| 'labeled-icon-button'
	| 'text-input'
	| 'textarea'
	| 'select-field'
	| 'status-badge'
	| 'status-chip'
	| 'detail-row'
	| 'label-value-pair'
	| 'progress-bar'
	| 'item-list'
	| 'message-bubble'
	| 'segmented-control';

export type SharedLibraryEntry = {
	name: string;
	aliases: string[];
	roles: SharedPrimitiveRole[];
	target?: string;
	status?: 'EXISTING' | 'PLANNED' | 'FAIL';
};

export type SharedLibraryMatch = {
	library: string;
	decision: 'reuse' | 'adapt';
	reason: string;
};
