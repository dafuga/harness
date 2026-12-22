// @harness-uid u_rvso7auqgo
export type CommandReply =
	/** `status` is named only when it is not 200. */
	| { kind: 'reply'; data: unknown; status?: number }
	| { kind: 'rejected'; status: number }
	/** Nothing is known about the effect. */
	| { kind: 'lost' };
