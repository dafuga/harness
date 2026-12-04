// @harness-uid u_2be2urrdbw
export type Ctx = { unitId: string; caseId: string };

export type Role =
	| { kind: 'scaffold' }
	| { kind: 'ok' | 'strict' | 'bad' }
	| { kind: 'read' | 'mutate'; path: string };

export interface ValueProof {
	lines: (importPath: string) => string[];
	roles: Role[];
}

export interface RoleFacts {
	compiles: boolean;
	failed: boolean;
	first: string;
	type: string;
}
