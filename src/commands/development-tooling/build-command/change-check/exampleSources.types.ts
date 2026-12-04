// @harness-uid u_kw7hf3onif
/** A file of one revision by its repository path; undefined when that revision lacks it. */
export type ExampleRead = (path: string) => Promise<string | undefined>;

/** One module of that revision: its repository path and text. */
export interface ExampleModule {
	path: string;
	text: string;
}
