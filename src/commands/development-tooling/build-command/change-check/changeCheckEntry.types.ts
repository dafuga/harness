// @harness-uid u_kw7hf3onif
/** Runs one command in the task folder and says whether it passed; tests give their own. */
export type Runner = (argv: string[], repo: string) => boolean;

/** What one edit task's check was asked to prove. */
export interface ChangeFlags {
	/** The commit the build started on. */
	base: string;
	target: string;
	/** The target is a shared unit: its props must stay compatible. */
	shared?: boolean;
	/** The page a shared layout part is extended for: it gains an example, every other stays. */
	page?: string;
	existing: string[];
	users: string[];
	added: string[];
	/** The shared tester's argv, as JSON, run after every test passed. */
	then?: string;
}
