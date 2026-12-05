import type { PreviewCases } from './shared';

const showDone = { text: 'Show done' };
const due = 'in 25m';

export const hubWorkDialogPreviewCases: PreviewCases = {
	'hub.component.planning-collaboration-hub-work-dialog-show-done-toggle': showDone,
	'hub.component.shared-primitives-done-filter-toggle': showDone,
	'hub.component.shared-primitives-due-time-badge': { text: due },
	'hub.component.shared-primitives-work-item-row': {
		title: 'Nudge real-call tests on staging',
		meta: 'Nudge · Grok Bot · In progress',
		due
	}
};
