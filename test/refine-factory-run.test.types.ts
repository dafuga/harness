export type Reply = {
	outputs?: Record<string, unknown>;
	error?: string;
	costUsd?: number;
	tookMs?: number;
};
