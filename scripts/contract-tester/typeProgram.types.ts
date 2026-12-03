// @harness-uid u_eu5foqgmtk
export interface ProofProgram {
	/** Error diagnostics in the unit's own source files (syntax and semantics). */
	sourceErrors: string[];
	/** Error count per 0-based line of the proof file. */
	proofLineErrors: Map<number, string[]>;
	/** Exported type names and value-export names of `typeFile`. */
	exportedTypes: Set<string>;
	valueExports: string[];
}
