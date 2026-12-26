import { z } from 'zod';
import { rememberOnDevice } from '@dafuga01/factory-runtime/modules/rememberOnDevice';
import type { HubScopeStore } from './hubScope.types';

const place = z.object({
	scene: z.string().min(1).max(129),
	path: z.array(z.string().min(1).max(129)).max(64).optional(),
	time: z.number().nonnegative(),
	speed: z.number().positive().max(4)
});
export type TimelinePlace = z.infer<typeof place>;

const device = rememberOnDevice({ format: 'json' });
const key = (project: string, design: string) =>
	'harness.hub.timelinePlace.' + [project, design].map(encodeURIComponent).join('/');

/** Where this person was in a design's timeline, and at what speed; null if not usable. */
export function readTimelinePlace(
	project: string,
	design: string,
	store?: HubScopeStore
): TimelinePlace | null {
	const saved = place.safeParse(device.read(() => store ?? localStorage, key(project, design)));
	return saved.success ? saved.data : null;
}

export function saveTimelinePlace(
	project: string,
	design: string,
	value: TimelinePlace,
	store?: HubScopeStore
): boolean {
	const checked = place.safeParse(value);
	return (
		checked.success && device.write(() => store ?? localStorage, key(project, design), checked.data)
	);
}
