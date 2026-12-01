export type SsrCheckResult =
	| { status: 'pass'; observed: unknown }
	| { status: 'fail'; error: string }
	| { status: 'invalid'; error: string };
