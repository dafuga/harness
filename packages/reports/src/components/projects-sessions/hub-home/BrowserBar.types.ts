export type AppEnvironmentState = 'ready' | 'asleep' | 'not-live' | 'secure-browser';

export type AppEnvironmentHealth =
	| 'healthy'
	| 'degraded'
	| 'unhealthy'
	| 'asleep'
	| 'not-live'
	| 'unknown';

export type AppOpenability = 'yes' | 'asleep' | 'not-live';

export interface AppEnvironmentItem {
	readonly id: string;
	readonly name: string;
	readonly version: string;
	readonly revision?: string;
	readonly address?: string | null;
	readonly health?: AppEnvironmentHealth;
	readonly state: AppEnvironmentState;
	readonly canBeOpened: AppOpenability;
	readonly openComments?: number;
	readonly allowedHosts?: readonly string[];
}

export type AppUrlRejectionReason =
	| 'missing'
	| 'invalid'
	| 'insecure'
	| 'credentials'
	| 'host-blocked';

export type SanitizedAppUrl =
	| {
			readonly ok: true;
			readonly origin: string;
			readonly href: string;
			readonly display: string;
			readonly host: string;
	  }
	| {
			readonly ok: false;
			readonly reason: AppUrlRejectionReason;
	  };

export interface BrowserBarProps {
	readonly environments: readonly AppEnvironmentItem[];
	readonly selectedEnvironmentId?: string | null;
	readonly address?: string | null;
	readonly version?: string | null;
	readonly openCommentsByEnvironment?: Readonly<Record<string, number>>;
	readonly allowedHosts?: readonly string[];
	readonly loading?: boolean;
	readonly onPickEnvironment?: (environmentId: string) => void;
	readonly onReload?: () => void;
}
