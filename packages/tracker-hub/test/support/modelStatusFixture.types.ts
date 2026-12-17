export interface ModelStatusWorkerOptions {
	node?: string;
	dbId?: string;
	importToken?: string;
	nodeSecrets?: Readonly<Record<string, string>>;
	macNode?: string;
	ingestNodes?: readonly string[];
	defaultOwner?: 'mac' | 'worker' | 'off';
	persistPath?: string;
	initialNow?: number;
}

export interface SignedHubCall {
	method: 'GET' | 'POST';
	path: string;
	node?: string;
	secret?: string;
	bearer?: string;
	body?: unknown;
	now?: number;
}
