export type ColdRun = {
	runtime: 'bun' | 'node';
	target: string;
	directory: string;
	item: { entry: string; code: string };
	expected: unknown;
};
