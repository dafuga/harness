export type CompareKey = `e:${string}` | `b:${string}` | `p:${string}:${string}`;

export type VersionPickerTab = 'env' | 'build' | 'proto';

export type VersionPickerTone = 'ok' | 'warn' | 'bad' | 'muted';

export interface VersionPickerEnvironmentOption {
	readonly id: string;
	readonly key: CompareKey;
	readonly name: string;
	readonly version?: string;
	readonly tone?: VersionPickerTone;
	readonly subtitle: string;
	readonly soon?: boolean;
	readonly off?: boolean;
}

export interface VersionPickerBuildOption {
	readonly version: string;
	readonly key: CompareKey;
	readonly commit: string;
	readonly builtAt: string;
	readonly note: string;
	readonly openable: boolean;
	readonly unavailableReason?: string;
	readonly nearestKey?: CompareKey;
	readonly environments: readonly string[];
}

export interface VersionPickerPrototypeOption {
	readonly planId: string;
	readonly planTitle: string;
	readonly version: string;
	/** Full immutable revision identifier (e.g. 64-char SHA-256) preserved for reads. */
	readonly revision?: string;
	readonly key: CompareKey;
	readonly latest: boolean;
	readonly note: string;
}

export interface PrototypePlanGroup {
	readonly planId: string;
	readonly planTitle: string;
	readonly versions: readonly VersionPickerPrototypeOption[];
}

export interface ComparePickerOptions {
	readonly environments: readonly VersionPickerEnvironmentOption[];
	readonly builds: readonly VersionPickerBuildOption[];
	readonly prototypeVersions: readonly VersionPickerPrototypeOption[];
}

export interface VersionPickerProps {
	readonly projectName?: string;
	readonly options: ComparePickerOptions;
	readonly selectedKey: CompareKey;
	readonly activeTab?: VersionPickerTab;
	readonly onTabChange?: (tab: VersionPickerTab) => void;
	readonly onPick?: (key: CompareKey) => void;
	readonly onClose?: () => void;
}
