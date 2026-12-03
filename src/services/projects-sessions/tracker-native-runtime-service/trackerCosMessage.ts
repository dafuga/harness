// @harness-uid u_bl6xl2h4a3
import {
	isCosQuestion,
	isTimeCriticalAlert,
	staleDispatchHeartbeatKind
} from './trackerCosAlertKinds';
import { chiefReviewEmergency } from './trackerCosDelivery';
import { cosFoldedLabel } from './trackerCosFreshness';
import { trackerCosInboxKinds } from './trackerCosInbox';
import { cosReceiptReference } from './trackerHostCos';
import type { TrackerWatchdogAlert } from './trackerHostWatchdog.types';

/** The 80x24 CoS pane showed about 500 bytes before scrolling. Leave room for wrapping. */
const cosMessageLimit = 450;
const cosBatchLimit = 4;
const cosAlertPreviewLength = 200;
/** A shortened preview must still say what its message is about. */
const shortestPreview = 80;
const namedItems = 6;
const rowSeparator = ' | ';
const cutMark = '…';

/**
 * Decisions go apart from other alerts. Routine session messages share the composer with
 * shortened previews; every other alert keeps its whole preview and the batch shrinks instead.
 */
export function selectCosBatch(alerts: readonly TrackerWatchdogAlert[]) {
	if (!alerts.length) return [];
	const batch = [alerts[0]];
	const urgent = isTimeCriticalAlert(alerts[0]);
	const question = isCosQuestion(alerts[0]);
	for (const alert of alerts.slice(1, cosBatchLimit)) {
		if (isTimeCriticalAlert(alert) !== urgent || isCosQuestion(alert) !== question) break;
		if (Buffer.byteLength(cosSummary([...batch, alert])) > cosMessageLimit) break;
		batch.push(alert);
	}
	return batch;
}

export function cosMessage(alerts: readonly TrackerWatchdogAlert[]) {
	const slots = new Map(
		alerts.flatMap(({ host, slots }) => (slots ? [[host, plainCosText(slots)] as const] : []))
	);
	const lines = [...slots].map(([host, line]) => `${host}: ${line}`);
	const trailer = lines.length ? ` || Slots by computer: ${lines.join(' || ')}` : '';
	const withSlots = cosSummary(alerts, trailer) + trailer;
	if (Buffer.byteLength(withSlots) <= cosMessageLimit) return withSlots;
	return fitCosPreview(cosSummary(alerts), cosMessageLimit);
}

/** @pure One line of text: control and line-break characters become spaces. */
export function plainCosText(text: string) {
	return text.replace(/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]+/gu, ' ');
}

function cosSummary(alerts: readonly TrackerWatchdogAlert[], trailer = '') {
	const references = alerts.map(cosReceiptReference).join(',');
	const header =
		'Tracker watchdog alerts for Chief of Staff. Review these items. ' +
		`Watchdog receipts: ${references} || `;
	const labels = alerts.map((alert) => rowLabel(alert) + cosFoldedLabel(alert));
	const previews = alerts.map(({ reason }) =>
		Array.from(plainCosText(reason).trim()).slice(0, cosAlertPreviewLength).join('')
	);
	const spare = cosMessageLimit - Buffer.byteLength(header + labels.join(rowSeparator) + trailer);
	const shown =
		(alerts.every(routine) || Boolean(trailer)
			? sharePreviews(previews, spare, trailer ? 40 : shortestPreview)
			: undefined) ?? previews;
	return header + labels.map((label, index) => label + shown[index]).join(rowSeparator);
}

/** A session's own update: not a decision, an outage or a security report. */
function routine(alert: TrackerWatchdogAlert) {
	const { kind, reason } = alert;
	return (
		trackerCosInboxKinds.has(kind) &&
		!isTimeCriticalAlert(alert) &&
		!isCosQuestion(alert) &&
		!chiefReviewEmergency(kind, reason)
	);
}

/**
 * @pure Give every preview an equal share of the bytes; a short one leaves its rest to the
 * others. Nothing is returned when a share is too small to be worth reading.
 */
function sharePreviews(
	previews: readonly string[],
	spare: number,
	minimum = shortestPreview
): string[] | undefined {
	const shown = [...previews];
	const bySize = previews
		.map((text, index) => ({ index, size: Buffer.byteLength(text) }))
		.sort((left, right) => left.size - right.size);
	let left = spare;
	for (const [place, { index, size }] of bySize.entries()) {
		const share = Math.floor(left / (previews.length - place));
		if (size > share) {
			if (share < minimum) return undefined;
			shown[index] = cutToBytes(previews[index], share);
		}
		left -= Buffer.byteLength(shown[index]);
	}
	return shown;
}

/** @pure Whole characters only, ending in a mark that says the text goes on. */
function cutToBytes(text: string, budget: number) {
	let kept = '';
	for (const character of text) {
		if (Buffer.byteLength(kept + character + cutMark) > budget) break;
		kept += character;
	}
	return kept.trimEnd() + cutMark;
}

function fitCosPreview(summary: string, budget: number) {
	if (Buffer.byteLength(summary) <= budget) return summary;
	// Remove any partial UTF-8 character at the composer boundary.
	return Buffer.from(summary).subarray(0, budget).toString('utf8').replace(/�$/u, '');
}

/** The row's items: the one it was raised for, then the others sent the same text. */
function rowLabel({ item_id, kind, host, also }: TrackerWatchdogAlert) {
	if (kind === staleDispatchHeartbeatKind) return `[scheduler] ${host}: `;
	const items = [item_id, ...(also ?? [])].map((id) => id.slice(0, 6));
	const more = items.length > namedItems ? `,+${items.length - namedItems}` : '';
	return `[${items.slice(0, namedItems).join(',')}${more}] `;
}
