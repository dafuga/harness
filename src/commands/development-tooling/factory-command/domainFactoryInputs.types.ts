// @harness-uid u_kw7hf3onif
/** One client step of a domain factory: a local derivation or a declared HTTP request. */
export interface DomainFactoryStepInput {
	id: string;
	port: string;
	/** `local only`, or `METHOD /api/...` exactly as the assembly runtime parses it. */
	apiRequest: string;
	/** New API proposals are not deployed route evidence. */
	proposal?: { storage: string; prerequisite: string };
	/** Runtime mock behaviour; http steps record fakes, never simulated success. */
	mock: 'fixture' | 'local-fake' | 'noop';
	label: string;
	/** Server handler that serves the request, cited as `file:symbol`. */
	server: string;
	/** Existing client source that makes or consumes the call. */
	client: string;
	inputs: string[];
	outputs: string[];
}

/** The single backend factory input for one Hub domain. Page factories are not domains. */
export interface DomainFactoryInput {
	domain: string;
	factory: string;
	summary: string;
	consumers: string[];
	supersedes: string[];
	notes: string[];
	steps: DomainFactoryStepInput[];
}
