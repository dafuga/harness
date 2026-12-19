// @harness-uid u_rzpjc6wqqy
export interface TrackerCapabilityPreflightFailure {
	readonly missing: readonly string[];
	readonly reason: string;
	readonly alertReason: string;
	readonly identity: string;
}

export interface TrackerDispatchCosAlert {
	readonly kind: string;
	readonly key: string;
	readonly identity: string;
	readonly reason: string;
	readonly host?: string;
}
