import type { PlatformEvent } from '../../../core/agents-providers/platformAdapter.types';
import type {
	AgentChannelBinding,
	AgentChannelQuietHours,
	AgentChannelSource
} from '../AgentChannelService.types';

export function matchingChannel(
	binding: AgentChannelBinding | undefined,
	source: AgentChannelSource,
	event: PlatformEvent
): binding is AgentChannelBinding {
	return Boolean(
		binding?.platform === source.platform &&
		binding.installationId === source.installationId &&
		binding.channelId === event.channelId &&
		binding.senderIds.includes(event.senderId)
	);
}

/** Match local wall-clock minutes. A malformed owner policy holds the turn. */
export function channelIsQuiet(quiet: AgentChannelQuietHours | undefined, at: number): boolean {
	if (!quiet) return false;
	const { start, end, timeZone } = quiet;
	if (![start, end].every((minute) => Number.isInteger(minute) && minute >= 0 && minute < 1440))
		return true;
	if (start === end) return true;
	try {
		const parts = new Intl.DateTimeFormat('en-GB', {
			timeZone,
			hourCycle: 'h23',
			hour: '2-digit',
			minute: '2-digit'
		}).formatToParts(at);
		const hour = Number(parts.find(({ type }) => type === 'hour')?.value);
		const minute = hour * 60 + Number(parts.find(({ type }) => type === 'minute')?.value);
		return start < end ? minute >= start && minute < end : minute >= start || minute < end;
	} catch {
		return true;
	}
}
