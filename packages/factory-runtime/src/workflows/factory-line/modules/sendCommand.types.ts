// @harness-uid u_rvso7auqgo
export type CommandReply =
	| { kind: 'reply'; data: unknown }
	| { kind: 'rejected'; status: number }
	/** Nothing is known about the effect. */
	| { kind: 'lost' };
