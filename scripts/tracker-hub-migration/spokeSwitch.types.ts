export interface TrackerSpokeUpstreamSummary {
	url: string;
	accessFile?: string;
	nodeScoped?: boolean;
	syncSecretFile: string;
}

export interface SwitchTrackerSpokeOptions {
	configPath: string;
	url: string;
	accessFile?: string;
	clearAccessFile?: boolean;
	syncSecretFile?: string;
	nodeScoped?: boolean;
	tag?: string;
	dryRun?: boolean;
	now?: () => Date;
}

export interface SwitchTrackerSpokeResult {
	action: 'switch';
	dryRun: boolean;
	configPath: string;
	backupPath?: string;
	node: string;
	before: TrackerSpokeUpstreamSummary;
	after: TrackerSpokeUpstreamSummary;
}

export interface RollbackTrackerSpokeOptions {
	configPath: string;
	backupPath: string;
	dryRun?: boolean;
}

export interface RollbackTrackerSpokeResult {
	action: 'rollback';
	dryRun: boolean;
	configPath: string;
	backupPath: string;
	node: string;
	restored: TrackerSpokeUpstreamSummary;
}
