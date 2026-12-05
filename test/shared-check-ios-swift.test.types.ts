export type Change = {
	files: string[];
	unlisted?: string[];
	project?: [before: string, after: string];
};
