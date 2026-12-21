import type { Snippet } from 'svelte';
import type { PushQuietHours } from '../../../../../../src/utils/projects-sessions/webPushContract.types';

export type TaskPreferences = { split: boolean; layout: 'board' | 'list' };
export type NotificationPreferences = { quiet: PushQuietHours; digest: boolean };
export type AgentPreferences = { defaultAgentId: string | null; defaultModel: string | null };
export type DevicePushStatus = 'on' | 'off' | 'blocked' | 'install' | 'unsupported';
export type SettingsOption = { value: string; label: string };
export type SettingsAgentOption = { id: string; name: string; model?: string | null };
export type SignedInDeviceRow = {
	id: string;
	name: string;
	lastSeenAt?: string;
	current?: boolean;
};

export interface SettingsDeviceSummary {
	notifications?: DevicePushStatus | null;
	linkedComputers?: { total: number; online: number } | null;
}

export interface SettingsPageProps {
	preferences: TaskPreferences;
	saved: boolean;
	change: (next: TaskPreferences) => void;
	accountName?: string;
	notificationPreferences?: NotificationPreferences;
	notificationSaved?: boolean;
	notificationChange?: (next: NotificationPreferences) => void;
	onTogglePush?: (enabled: boolean) => void;
	deviceSettings?: SettingsDeviceSummary;
	agents?: readonly SettingsAgentOption[] | null;
	modelOptions?: readonly string[] | null;
	agentPreferences?: AgentPreferences;
	agentSaved?: boolean;
	agentChange?: (next: AgentPreferences) => void;
	devices?: readonly SignedInDeviceRow[] | null;
	onRemoveDevice?: (id: string) => void;
	onConnectDevice?: () => void;
	onOpenComputers?: () => void;
	onLogout?: () => void;
	loading?: boolean;
	unavailable?: boolean;
	empty?: boolean;
	retry?: () => void;
	accountPanel?: Snippet;
	settingsPanel?: Snippet;
	children?: Snippet;
}
