import type {
	AgentPreferences,
	DevicePushStatus,
	NotificationPreferences,
	SettingsAgentOption,
	SignedInDeviceRow
} from '$reports/lib/projects-sessions/hub-home/SettingsFactory';

export interface HubSettingsLoadResult {
	devices: SignedInDeviceRow[] | null;
	computers: { total: number; online: number } | null;
	notifications: DevicePushStatus | null;
}

export interface HubBuiltSettingsProps {
	agents: readonly SettingsAgentOption[] | null;
	preferences?: { split: boolean; layout: 'board' | 'list' };
	onPreferencesChange?: (next: { split: boolean; layout: 'board' | 'list' }) => void;
}

export interface HubSettingsSnapshot {
	devices: SignedInDeviceRow[] | null;
	computers: { total: number; online: number } | null;
	notifications: DevicePushStatus | null;
	notificationPreferences: NotificationPreferences;
	agentPreferences: AgentPreferences;
}
