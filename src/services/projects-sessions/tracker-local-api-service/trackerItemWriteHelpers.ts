// @harness-uid u_g7kdpz7bel
import type { TrackerLocalApiDependencies } from '../TrackerLocalApiService.types';
import type {
	TrackerItemFields,
	TrackerItemInput
} from '../../../utils/projects-sessions/normalizeTrackerItemFields.types';
import { trackerBlockDependencyWarning } from './trackerBlockDependency';
import { guardTrackerItemStart } from './trackerLocalItemMutation';
import { trackerResponse } from './trackerLocalResponse';
import type { TrackerItemRoute } from './writeTrackerItem.types';

export function recordBlockFollowUp(
	store: TrackerLocalApiDependencies['store'],
	write: {
		action: TrackerItemRoute['action'];
		plan: { itemId: string; fields: TrackerItemFields | null };
		body: Record<string, unknown>;
		actor: string | null;
	}
): string | undefined {
	if (write.action !== 'block') return undefined;
	const adjacentNote = typeof write.body.note === 'string' ? write.body.note.trim() : '';
	if (adjacentNote)
		store.appendLocal({
			itemId: write.plan.itemId,
			fields: { 'note+': adjacentNote },
			actor: write.actor
		});
	return trackerBlockDependencyWarning(store, write.plan.fields?.blocked_reason);
}

export function itemWriteResponse(
	items: TrackerLocalApiDependencies['items'],
	plan: { itemId: string; fields: TrackerItemFields | null },
	status: number,
	notices: { cosOnly: boolean; dependencyWarning?: string }
): Response {
	const stored = items.getStored(plan.itemId);
	const response = trackerResponse(status, {
		...stored,
		...(notices.cosOnly && { review_status: 'awaiting Chief of Staff review' }),
		...(notices.dependencyWarning && { dependency_warning: notices.dependencyWarning })
	});
	const title = plan.fields?.title;
	if (typeof title === 'string' && title !== stored.title)
		response.headers.set('x-tracker-title-shortened', 'true');
	if (notices.dependencyWarning)
		response.headers.set(
			'x-tracker-dependency-warning',
			notices.dependencyWarning.replace(/[\r\n]+/g, ' ')
		);
	return response;
}

export function guardTrackerStartAction(
	ports: TrackerLocalApiDependencies,
	action: TrackerItemRoute['action'],
	itemId: string,
	body: TrackerItemInput
) {
	if (action !== 'start') return;
	const item = ports.items.getStored(itemId);
	guardTrackerItemStart({ database: ports.store.database, item, sessionRun: body.session_run });
}
