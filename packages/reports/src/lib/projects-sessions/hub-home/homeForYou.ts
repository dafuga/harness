// @harness-uid u_dpe5j4r3is
import { z } from 'zod';
import type { TrackerItemRecord } from '../project-overview/projectOverviewTracker.types';
import { homeText } from './homeTrackerText';
import type { HomeInfoCard } from './homeForYou.types';

export const trackerInfoId = z.string().regex(/^\d{15}-\d{6}-[^\s]{1,175}$/);
const text = (max: number) =>
	z
		.string()
		.min(1)
		.max(max)
		.transform((value) => homeText(value, max) ?? '');
const infoMessage = z.object({
	id: trackerInfoId,
	text: text(4000),
	by: text(80),
	at: z.iso.datetime()
});
export const trackerInfoMessages = z.array(infoMessage);
export const homeForYouPayload = z.array(
	z.object({
		itemId: z.string().regex(/^[a-z0-9-]{1,80}$/i),
		title: text(500),
		project: text(200),
		messages: trackerInfoMessages.nonempty()
	})
);

function infoCard(item: TrackerItemRecord): HomeInfoCard[] {
	if (item.deleted || item.sensitive || item.status === 'ignored' || !item.unread_info?.length)
		return [];
	return [
		{
			itemId: item.id,
			title: homeText(item.title, 500) ?? 'Untitled task',
			project: homeText(item.project || item.agent, 200) ?? 'No project',
			messages: item.unread_info
		}
	];
}

/** Unread updates remain available beyond the age limit of the Done column. */
export function listHomeForYou(items: TrackerItemRecord[]): HomeInfoCard[] {
	return items.flatMap(infoCard).sort((a, b) => a.messages[0].id.localeCompare(b.messages[0].id));
}
