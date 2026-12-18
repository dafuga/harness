export interface HubWorkerOptions {
	node?: string;
	dbId?: string;
	syncSecret?: string;
	importToken?: string;
	persistPath?: string;
	nodeSecrets?: Readonly<Record<string, string>>;
	/** Additional Worker text vars (e.g., Chief webhook URL and intervals). */
	vars?: Readonly<Record<string, string>>;
	/** Secrets a still-running object kept from before the Worker's secrets changed. */
	staleObjectSecrets?: Readonly<Record<string, string>>;
}

export interface SignedRequestOptions {
	method: 'GET' | 'POST';
	path: string;
	text?: string;
	node?: string | null;
	secret?: string;
	now?: number;
}

export interface HubWorkerFixture {
	origin: string;
	fetch(path: string, init?: RequestInit): Promise<Response>;
	send(options: SignedRequestOptions): Promise<Response>;
	query<T extends Record<string, SqlStorageValue>>(
		sql: string,
		...bindings: unknown[]
	): Promise<T[]>;
	stop(): Promise<void>;
}
