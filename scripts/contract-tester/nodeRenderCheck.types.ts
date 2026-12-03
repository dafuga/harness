// @harness-uid u_xcmop4i5wf
export type SsrCheckResult =
	| { status: 'pass'; observed: unknown }
	| { status: 'fail'; error: string }
	| { status: 'invalid'; error: string };
