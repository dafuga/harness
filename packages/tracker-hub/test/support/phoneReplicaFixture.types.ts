export interface PhoneReplicaFixtureOptions {
	mock: true;
	dbId?: string;
	importToken?: string;
	persistPath?: string;
	nodeSecrets?: Readonly<Record<string, string>>;
	jobsNode?: string;
	initialNow?: number;
}

export interface SignedPhoneRequest {
	method: 'GET' | 'POST';
	path: string;
	node: string;
	secret: string;
	text?: string;
	headers?: Readonly<Record<string, string>>;
	now?: number;
}

export interface PhoneReplicaFixture {
	origin: string;
	logs: string[];
	fetch(path: string, init?: RequestInit): Promise<Response>;
	send(request: SignedPhoneRequest): Promise<Response>;
	admin(path: string, body: unknown, token?: string): Promise<Response>;
	advanceClock(ms: number): Promise<void>;
	stop(): Promise<void>;
}
