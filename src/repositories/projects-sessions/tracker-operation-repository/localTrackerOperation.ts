// @harness-uid u_c5mwmd6z6z
import type { SqliteDatabase } from '../../../core/development-tooling/sqliteTypes';
import { nextTrackerClock } from '../../../utils/projects-sessions/nextTrackerClock';
import type { TrackerLocalOperation, TrackerOperation } from '../TrackerOperationRepository.types';

const maxTitleCodePoints = 70;
export const originalTitlePrefix = 'Original title: ';

export function localTrackerOperation(
	database: SqliteDatabase,
	request: TrackerLocalOperation,
	now: number
): TrackerOperation {
	const { node, itemId } = request;
	const fields = compactTitleFields(request.fields);
	if (!node || /\s/.test(node)) throw new TypeError('Tracker node name is required');
	const { hlc: floor } = database.prepare('SELECT max(hlc) AS hlc FROM ops').get() as {
		hlc: string | null;
	};
	const hlc = nextTrackerClock(node, now, floor);
	const actor = operationActor(request.actor);
	return { op_id: hlc, item_id: itemId, fields, hlc, node, ...(actor ? { actor } : {}) };
}

export function operationActor(actor: string | null | undefined): string | null {
	if (actor == null) return null;
	// eslint-disable-next-line no-control-regex -- The Tracker actor field excludes ASCII control characters.
	const printable = String(actor).replace(/[\x00-\x1f\x7f]/g, '');
	return printable.trim().slice(0, 80) || null;
}

/** Keep the title and the full submission in the same replicated journal entry. */
function compactTitleFields(fields: TrackerOperation['fields']): TrackerOperation['fields'] {
	const title = fields.title;
	if (typeof title !== 'string' || [...title].length <= maxTitleCodePoints) return fields;
	const original = originalTitlePrefix + title;
	const note = fields['note+'];
	return {
		...fields,
		title: shortTitle(title),
		'note+': note === undefined ? original : `${original}\n\n${String(note)}`
	};
}

function shortTitle(title: string): string {
	const clean = title
		.replace(/^[\w.-]+\/[\w.-]+\s+#\d+:\s*/, '')
		.replace(/\([^()]*(?:\([^()]*\)[^()]*)*\)/g, ' ')
		.replace(/\b[a-z][a-z0-9+.-]*:\/\/[^\s]+/gi, ' ')
		.replace(/(?:^|\s)(?:[^\s/]*\/)+[^\s,;]*/g, ' ')
		.replace(/\[(?:#?\d+|[a-z0-9]{6,10})\]|#\d+\b/g, ' ')
		.replace(/\b(?=[a-z0-9]{6,10}\b)(?=[a-z0-9]*\d)(?=[a-z0-9]*[a-z])[a-z0-9]+\b/g, ' ')
		.trim();
	const clause = clean.split(/[,;.!?](?:\s|$)|\s+[-–—]\s+|\n/, 1)[0];
	const text = (clause || clean)
		.replace(/\s+/g, ' ')
		.replace(/\s*[:–—-]+$/, '')
		.trim();
	const points = [...text];
	if (points.length <= maxTitleCodePoints) return text || 'Tracker item';
	const prefix = points.slice(0, maxTitleCodePoints).join('');
	return points[maxTitleCodePoints] === ' ' ? prefix : prefix.replace(/\s+\S*$/, '').trimEnd();
}
