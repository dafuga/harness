import {
	trackerAttachmentDocumentBytes,
	trackerAttachmentDocumentSchema
} from '../../../../../../src/utils/projects-sessions/trackerAttachmentDocumentBytes';
import { trackerAttachmentLimits } from '../../../../../../src/utils/projects-sessions/trackerAttachmentLimits';
import type { FeedbackStore } from './feedbackPolicy.types';
import { homeKey } from '../hub-home/homeStore';
import type {
	FeedbackAttachmentSummary,
	FeedbackInput,
	FeedbackTrackerItem
} from './feedbackInput.types';

const ATTACHMENT_TITLE = 'Hub feedback screenshot';
const QUEUE_EXPIRY_MS = 2 * 60 * 1000;
const MAX_QUEUED_PER_ACTOR = 100;

async function sha256Hex(text: string): Promise<string> {
	const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
	return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, '0')).join('');
}

async function privateDocKey(ownerId: string, id: string): Promise<string> {
	const ownerSegment = (await homeKey(ownerId)).split('/').at(-1);
	return `hub-home-docs/v1/${ownerSegment}/${id}`;
}

/** Builds and validates the private tracker attachment document for one feedback screenshot. */
export function buildFeedbackAttachmentDocument(input: FeedbackInput) {
	const markdown = `# ${ATTACHMENT_TITLE}\n\nPath: \`${input.path}\`\n\n![${ATTACHMENT_TITLE}](feedback-screenshot)`;
	const parsed = trackerAttachmentDocumentSchema.parse({
		kind: 'doc',
		title: ATTACHMENT_TITLE,
		markdown,
		images: { 'feedback-screenshot': input.screenshot }
	});
	const bytes = trackerAttachmentDocumentBytes(parsed);
	if (bytes > trackerAttachmentLimits.documentBytes) {
		throw new Error('attachment-too-large');
	}
	return { document: parsed, bytes };
}

/** Stores the screenshot as a private owner-scoped tracker attachment in R2. */
export async function storeFeedbackAttachment(
	bucket: FeedbackStore,
	ownerId: string,
	input: FeedbackInput
): Promise<FeedbackAttachmentSummary> {
	const { document, bytes } = buildFeedbackAttachmentDocument(input);
	const text = JSON.stringify(document);
	const id = await sha256Hex(text);
	await bucket.put(await privateDocKey(ownerId, id), text, {
		httpMetadata: { contentType: 'application/json' }
	});
	return { id, kind: 'doc', title: ATTACHMENT_TITLE, bytes };
}

/** Queues a Chief-of-Staff feedback item in D1 for authenticated native Tracker pickup. */
export async function queueFeedbackItem(
	db: D1Database,
	actorId: string,
	item: FeedbackTrackerItem,
	now: number
): Promise<boolean> {
	const result = await db
		.prepare(
			`INSERT OR IGNORE INTO hub_home_chat (actor_id, id, payload, created_at, status)
			SELECT ?, ?, ?, ?, 'queued' WHERE (
				SELECT count(*) FROM hub_home_chat WHERE actor_id = ? AND status = 'queued' AND created_at > ?
			) < ?`
		)
		.bind(
			actorId,
			item.id,
			JSON.stringify(item),
			now,
			actorId,
			now - QUEUE_EXPIRY_MS,
			MAX_QUEUED_PER_ACTOR
		)
		.run();
	return (result.meta?.changes ?? 0) === 1;
}
