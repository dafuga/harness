// @harness-uid u_qtbgjffeqx
import type { TrackerHiddenItem, TrackerHiddenRow } from './trackerHiddenItems.types';
import { trackerPrivateName } from './trackerUnattendedHold';

const plain = (title?: string | null) => (title ?? '').trim().toLowerCase();

/**
 * @pure Every deleted, sensitive, ignored, personal and family item, and everything below one: a
 * step of a private plan is private too. A personal agent or a personal project is enough.
 */
export function trackerHiddenItems(rows: TrackerHiddenRow[]): TrackerHiddenItem[] {
	const gone = (row: TrackerHiddenRow) => Number(row.deleted) !== 0 || row.status === 'ignored';
	const own = (row: TrackerHiddenRow) =>
		Number(row.sensitive) !== 0 || trackerPrivateName(row.agent) || trackerPrivateName(row.project);
	const steps = new Map<string, TrackerHiddenRow[]>();
	for (const row of rows)
		if (row.parent) steps.set(row.parent, [...(steps.get(row.parent) ?? []), row]);
	const below = (start: TrackerHiddenRow[]) => {
		const ids = new Set(start.map((row) => row.id));
		// A set also visits what is added while it is walked.
		for (const id of ids) for (const step of steps.get(id) ?? []) ids.add(step.id);
		return ids;
	};
	const secret = below(rows.filter(own));
	const hidden = below(rows.filter((row) => gone(row) || own(row)));
	const open = new Set(rows.filter(({ id }) => !hidden.has(id)).map(({ title }) => plain(title)));
	return rows
		.filter(({ id }) => hidden.has(id))
		.map(({ id, title }) => ({
			id,
			title: title && !open.has(plain(title)) ? title : null,
			secret: secret.has(id)
		}));
}
