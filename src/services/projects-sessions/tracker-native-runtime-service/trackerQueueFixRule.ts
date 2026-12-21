// @harness-uid u_bl6xl2h4a3
import type { TrackerItem } from '../../../repositories/projects-sessions/TrackerItemReadRepository.types';

const queueWork = /shared[- ]?checks?\b.{0,40}\b(?:queue|worker|latch|lease)|\bcheck queue\b/i;

export const trackerQueueFixRule =
	'The former check queue is retired. Use `harness test units --status` to inspect the warm pool. Never restart a retired runner.';

export function needsQueueFixRule(item: Pick<TrackerItem, 'title' | 'notes'>): boolean {
	return queueWork.test(`${item.title}\n${(item.notes ?? '').slice(0, 4000)}`);
}
