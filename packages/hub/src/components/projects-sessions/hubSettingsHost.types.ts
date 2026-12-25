import type { SettingsAgentOption } from '$reports/lib/projects-sessions/hub-home/SettingsFactory';
import type * as Settings from '$reports/lib/projects-sessions/hub-home/SettingsFactory';

export interface HubBuiltSettingsProps {
	agents: readonly SettingsAgentOption[] | null;
	preferences?: { split: boolean; layout: 'board' | 'list' };
	/** Device-local preference storage, wired by the page. */
	storage: HubSettingsStorage;
}

export type HubSettingsStorage = Pick<
	typeof Settings,
	| 'readTaskPreferences'
	| 'saveTaskPreferences'
	| 'readNotificationPreferences'
	| 'saveNotificationPreferences'
	| 'readAgentPreferences'
	| 'saveAgentPreferences'
>;
