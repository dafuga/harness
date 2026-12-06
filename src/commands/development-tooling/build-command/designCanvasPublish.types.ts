// @harness-uid u_kw7hf3onif
/** Where reviewers read a drawn canvas. */
export interface Publication {
	commit: string;
	branch: string;
	repository: string;
}

export interface DesignPublisher {
	/** Refuses, before any model call, a checkout whose design could not be published. */
	preflight: () => Promise<void>;
	publish: (
		canvasRoot: string,
		canvas: string,
		options?: { parent?: string }
	) => Promise<Publication>;
}
