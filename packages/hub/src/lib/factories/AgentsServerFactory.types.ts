export type AgentAction = 'start' | 'pause' | 'resume' | 'status';
export type AgentRunState = 'ready' | 'running' | 'paused' | 'stalled';
export type AgentReceiptState = 'running' | 'paused' | 'stalled' | 'failed';

export interface AgentIntent {
	readonly actor: string;
	readonly account: string;
	readonly task: string;
	readonly host: string;
	readonly correlation: string;
	readonly run: string;
	readonly action: AgentAction;
}

export interface AgentAuthority {
	readonly actor: string;
	readonly account: string;
	readonly task: string;
	readonly host: string;
	readonly correlation: string;
	readonly run: string;
	readonly allowed: readonly AgentAction[];
	readonly online: boolean;
	readonly state: AgentRunState;
	readonly position: number;
	readonly receipt?: unknown;
}

export interface AgentReceipt extends AgentIntent {
	readonly position: number;
	readonly state: AgentReceiptState;
}

export type AgentHostPort = (
	intent: Readonly<AgentIntent & { position: number }>
) => Promise<unknown>;

export type AgentFactoryOutcome =
	| { readonly status: 'denied' }
	| { readonly status: 'unconfirmed' }
	| { readonly status: 'unavailable' }
	| {
			readonly status: 'waiting-for-computer';
			readonly host: string;
			readonly run: string;
			readonly position: number;
	  }
	| {
			readonly status: AgentReceiptState;
			readonly run: string;
			readonly position: number;
	  };

export interface AgentRunRecord {
	readonly actor: string;
	readonly account: string;
	readonly task: string;
	readonly host: string;
	readonly run: string;
	readonly state: AgentRunState;
	readonly position: number;
}

export interface AgentRunFeedEvent {
	readonly run: string;
	readonly state: AgentRunState;
	readonly position: number;
	readonly updatedAt: string;
}

export interface AgentMachineRecord {
	readonly host: string;
	readonly asleep: boolean;
	readonly lastSeenAt?: string;
}

export interface AgentLiveStatus {
	readonly status: AgentRunState | 'waiting-for-computer' | 'missing';
	readonly host: string;
	readonly run: string;
	readonly position: number | null;
	readonly lastSeenAt?: string;
}
