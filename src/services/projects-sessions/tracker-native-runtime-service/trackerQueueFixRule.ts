// @harness-uid u_bl6xl2h4a3
import type { TrackerItem } from '../../../repositories/projects-sessions/TrackerItemReadRepository.types';

const queueWork = /shared[- ]?checks?\b.{0,40}\b(?:queue|worker|latch|lease)|\bcheck queue\b/i;

export const trackerQueueFixRule = `## Shared check queue work: clean the live queue first
You own a fix for the shared check queue, so its live health comes before your own check. Before you wait on any check:
- On the queue host, list \`scripts/shared-checks.ts\` clients with their parents. Stop (SIGTERM, by PID) only clients whose caller is gone: an ancestor reparented to pid 1 (a land-check shell or \`tracker land\` whose ssh died). Keep clients under a live ssh session or tmux.
- Cancelling a request only writes its result; it does not stop the process holding the queue.
- Note the queue length and the newest finished request before and after, and confirm requests finish again.
- Never wait on your own check while the queue has finished nothing for 30 minutes; fix or escalate the queue first with \`tracker alert\`.`;

export function needsQueueFixRule(item: Pick<TrackerItem, 'title' | 'notes'>): boolean {
	return queueWork.test(`${item.title}\n${(item.notes ?? '').slice(0, 4000)}`);
}
