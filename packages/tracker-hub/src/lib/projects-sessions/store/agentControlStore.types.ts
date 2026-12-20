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

export type AgentControlResult = AgentControlCommand & {
	status: 'applied' | 'failed';
};
