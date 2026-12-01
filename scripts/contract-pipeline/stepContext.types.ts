// @harness-uid u_h2cj5iwl23
export type SourceFile = { name: string; text: string };

/** How much of the imported files a prompt takes: characters per file and in all, and how deep. */
export type Budget = { file: number; total: number; depth: number };

export interface DependencyContext {
	/** The imported files a prompt shows; a file cut for size says so in its first or last line. */
	files: SourceFile[];
	/** Imported files left out because the total was reached. */
	omitted: string[];
}
