export type RelayRequest = {
	operation: string;
	scope: 'due' | 'automatic';
	id: string;
	token: string;
	peer: string;
};

export type LeaseRow = {
	owner: string;
	generation: number;
	expiresAt: number;
};

export type RelayState = {
	rows: Map<string, LeaseRow>;
	receipts: Map<string, string>;
	pending: Map<string, RelayRequest & { resolve: (allowed: boolean) => void }>;
	wake?: () => void;
	firstPull: boolean;
};
