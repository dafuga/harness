// @harness-uid u_bl6xl2h4a3
import { isTrackerAwaitingAnswer } from '../../../utils/projects-sessions/isTrackerAwaitingAnswer';
import { createHash } from 'node:crypto';
import { TrackerItemReadRepository } from '../../../repositories/projects-sessions/TrackerItemReadRepository';
import { planTrackerItemMutation } from '../../../utils/projects-sessions/planTrackerItemMutation';
import type { TrackerPersistenceService } from '../TrackerPersistenceService';
import type {
	TrackerTranscriptExposure,
	TrackerTranscriptRotation
} from './trackerTranscriptExposure.types';
import { recordWatchdogAlert } from './trackerHostWatchdogAlerts';
import { trackerReportedValueKey, trackerStoredItem } from './trackerTranscriptRecords';

export function recordTrackerTranscriptExposure(
	store: TrackerPersistenceService,
	exposure: TrackerTranscriptExposure,
	now: number
): void {
	const { type, byte, session, identity, itemId } = exposure;
	const event = createHash('sha256')
		.update(identity + ':' + type)
		.digest('hex');
	const marker = 'tracker_secret_report:' + event;
	if (Number(store.getMeta(marker) ?? -1) >= byte) return;
	// A session's value is reported once, whatever was answered about it.
	const value = exposure.digest && trackerReportedValueKey(session, type, exposure.digest);
	if (value && store.getMeta(value) != null) return;
	const items = new TrackerItemReadRepository(store.database);
	const source = trackerStoredItem(items, itemId);
	const rotationId = event.slice(0, 10);
	const previousRotation = trackerStoredItem(items, rotationId);
	const position = { [marker]: String(byte) };
	// An open rotation absorbs a later hit; a different value can still reopen it once it is done.
	if (previousRotation && previousRotation.status !== 'done') {
		store.writeMeta(position);
		return;
	}
	const persist = () => store.writeMeta({ ...position, ...(value && { [value]: '1' }) });
	const question = `${type} detected in session ${session}, byte ${byte}. Rotate affected credentials through the secret-safe path.`;
	const note = source ? `Tracker item ${source.id}. ${question}` : question;
	const rotation = { rotationId, type, session, note, reopen: !!previousRotation };
	const fields = rotationFields(store, rotation, now);
	if (source)
		recordWatchdogAlert(
			store,
			{
				itemId: source.id,
				kind: 'credential exposure: ' + type,
				reason: question,
				identity: event + ':' + byte
			},
			now
		);
	flagExposedSource(store, source, question);
	store.appendLocal(
		{ itemId: rotationId, fields: { ...fields, needs_daniel: 1, question } },
		persist
	);
}

function rotationFields(
	store: TrackerPersistenceService,
	{ rotationId, type, session, note, reopen }: TrackerTranscriptRotation,
	now: number
) {
	if (reopen) return { status: 'open', resolved: 0, 'note+': note };
	const title = `Rotate exposed ${type} (${session.slice(0, 8)})`;
	const body = { title, agent: 'tracker', sensitive: true, notes: note };
	const context = { now, node: store.node, candidates: [] };
	return planTrackerItemMutation({ action: 'add', itemId: rotationId, body }, context).fields;
}

/** A leaked credential is a security alert, not a session ping, so the source stays flagged. */
function flagExposedSource(
	store: TrackerPersistenceService,
	source: ReturnType<typeof trackerStoredItem>,
	question: string
) {
	if (source && !isTrackerAwaitingAnswer(source))
		store.appendLocal({ itemId: source.id, fields: { needs_daniel: 1, resolved: 0, question } });
}
