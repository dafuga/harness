import type { PreviewCases } from './shared';

const showDone = { text: 'Show done' };
const due = 'in 25m';
const soon = {
	title: 'Nudge real-call tests on staging',
	meta: 'Nudge · Grok Bot · In progress',
	due
};
const workRows = {
	rows: [
		{
			title: 'Approve the Nudge production window',
			meta: 'Nudge · Chief of Staff · Needs you',
			due: 'overdue 20m',
			tone: 'overdue' as const
		},
		{ ...soon, tone: 'soon' as const },
		{
			title: 'Hub home redesign mockups',
			meta: 'Harness · Harness builder · In progress',
			due: 'in 6h',
			tone: 'later' as const
		}
	]
};

const tones = workRows.rows.map((row) => row.tone);
export const hubWorkDialogPreviewVariants: Record<string, string[]> = {
	'hub.component.planning-collaboration-hub-work-dialog-task-list': tones,
	'hub.component.shared-primitives-work-item-list': tones
};

export function hubWorkDialogPreviewRows(tone: string) {
	return tone ? workRows.rows.filter((row) => row.tone === tone) : workRows.rows;
}

export const hubWorkDialogPreviewCases: PreviewCases = {
	'hub.component.planning-collaboration-hub-work-dialog-show-done-toggle': showDone,
	'hub.component.planning-collaboration-hub-work-dialog-task-list': workRows,
	'hub.component.shared-primitives-done-filter-toggle': showDone,
	'hub.component.shared-primitives-due-time-badge': { text: due },
	'hub.component.shared-primitives-work-item-list': workRows,
	'hub.component.shared-primitives-work-item-row': soon
};
