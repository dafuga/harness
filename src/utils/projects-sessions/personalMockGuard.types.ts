// @harness-uid u_72cflul75q
/** Environment read by the personal mock switch. Only HARNESS_PERSONAL_MOCK=1 turns mock mode on. */
export type PersonalMockEnv = Readonly<Record<string, string | undefined>>;

/** Build and host facts the guard checks before it allows mock mode. */
export interface PersonalMockContext {
	isProductionBuild?: boolean;
	host?: string;
}

/** Resolved mock state. `badge` and `logPrefix` are empty when mock mode is off. */
export interface PersonalMockState {
	enabled: boolean;
	badge: 'MOCK' | null;
	logPrefix: string;
}
