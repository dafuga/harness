export type Exports = Record<string, unknown>;

export type Loader = (file: string) => Promise<Exports>;

export type Performed = { ok: true; value: unknown } | { ok: false; reason: string };

/** A resolved call shape: `invoke` when it names a function, otherwise the `value` it names. */
export type Target =
	| { ok: true; invoke?: (args: unknown[]) => unknown; value?: unknown }
	| { ok: false; reason: string };

/** How the worker loads modules for one row: plain imports, or a package's Vite server. */
export interface RowLoader {
	/** Loads a repository-relative source file. */
	load: Loader;
	/** Loads a package by name the way the row's own modules resolve it. */
	loadPackage(name: string): Promise<Exports>;
	/** Imports of names a module stand-in does not export, recorded while modules were loaded. */
	faults: string[];
}

/** What an endpoint answered, as row data can state it. */
export interface Answer {
	status: number;
	/** Header values by lower-case name. */
	headers: Record<string, string>;
	text: string;
	/** The parsed body, when the content type says JSON and the text is JSON. */
	json?: unknown;
}

/** What a command line did: its exit code and everything it wrote. */
export interface CliRun {
	exit: number;
	stdout: string;
	stderr: string;
}
