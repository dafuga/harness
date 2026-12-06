export type Case = { name: string; input: unknown } & (
	| { output: unknown; error?: never }
	| { error: unknown; output?: never }
);
