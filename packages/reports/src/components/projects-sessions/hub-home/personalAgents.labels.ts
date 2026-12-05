// @harness-uid u_skvctryox2
/**
 * Fixed option lists and labels for the Personal agents dialogs. They are values, so they live
 * beside the type declarations in personalAgents.types.ts rather than inside it.
 */
import type { ChannelPlatform, PersonalToolKind } from './personalAgents.types';

export const PERSONAL_TOOL_KINDS: readonly PersonalToolKind[] = [
	'imessage',
	'email',
	'whatsapp',
	'telegram',
	'slack',
	'calendar',
	'photos'
];

export const PERSONAL_TOOL_LABELS: Readonly<Record<PersonalToolKind, string>> = {
	imessage: 'iMessage and SMS',
	email: 'Email',
	whatsapp: 'WhatsApp',
	telegram: 'Telegram',
	slack: 'Slack',
	calendar: 'Calendar',
	photos: 'Photos'
};

export const CHANNEL_PLATFORM_LABELS: Readonly<Record<ChannelPlatform, string>> = {
	slack: 'Slack channel',
	telegram: 'Telegram group',
	messenger: 'Messenger group chat'
};
