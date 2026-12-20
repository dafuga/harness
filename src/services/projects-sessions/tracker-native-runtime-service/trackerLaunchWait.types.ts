export type ParityVerdictFile = {
	checkedAt?: string;
	items?: Record<string, { mode?: string; ready?: boolean; blockers?: string[] }>;
};

export type ParityEntry = NonNullable<ParityVerdictFile['items']>[string];
