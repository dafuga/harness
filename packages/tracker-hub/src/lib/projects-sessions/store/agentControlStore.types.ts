export type AgentControlCommand = {
	actor: string;
	project: string;
	requestId: string;
	run: string | number;
	host: string;
	action: 'pause' | 'resume';
	position: number;
};

export type AgentControlReceipt = AgentControlCommand & {
	status: 'pending' | 'applied' | 'failed';
};

export type RunIncarnation = { itemId: string; startedAt: number };

export type AgentControlResult = AgentControlCommand &
	RunIncarnation & {
		status: 'applied' | 'failed';
	};
