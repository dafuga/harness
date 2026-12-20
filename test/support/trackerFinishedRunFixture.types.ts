export interface FakeRunTree {
	shPid: number;
	agentPid: number;
	childPid: number;
	token: string;
	cleanup(): void;
}

export interface SeededRunSpec {
	node?: string;
	id: number;
	itemId: string;
	autoToken: string;
	cli: string;
	state: 'finished' | 'running';
	startedAt: number;
	endedAt: number | null;
}
