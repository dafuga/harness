export type MacStartScope = 'due' | 'automatic';

export type MacStartPermitItem = {
	operation: string;
	scope: MacStartScope;
	id: string;
	token: string;
	peer: string;
};

export type MacStartPermitOutcome = 'granted' | 'denied' | 'revoked';

export type MacStartPollReply = {
	active: boolean;
	requests: MacStartPermitItem[];
};

export type MacStartResultReply = {
	accepted: boolean;
	allowed: boolean;
	reason?: 'invalid' | 'stale' | 'replay' | 'revoked';
};

export type MacStartPermitRequest = {
	scope: MacStartScope;
	id: string;
	token: string;
	peer: string;
	callerKey: string;
	signal?: AbortSignal;
	timeoutMs?: number;
};

export type PendingMacStartPermit = MacStartPermitItem & {
	owner: string;
	generation: number;
	callerKey: string;
	dispatched: boolean;
	resolve: (outcome: MacStartPermitOutcome) => void;
};
