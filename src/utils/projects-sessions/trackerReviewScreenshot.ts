// @harness-uid u_l6jptzpgas
import { trackerAttachmentLimits as limits } from './trackerAttachmentLimits';
import { trackerItemError } from './trackerItemError';
import { storedTrackerAttachments } from './storedTrackerAttachments';
import { trackerAttachments } from './trackerAttachments';
import { deliveryReviewKind, isReviewScreenshot } from './trackerDeliveryReview';
import type { TrackerItemSnapshot } from './planTrackerItemMutation.types';
import type { TrackerItemInput } from './normalizeTrackerItemFields.types';

function currentReview(item: TrackerItemSnapshot, version: TrackerItemInput['review_question']) {
	return (
		item.needs_daniel &&
		!item.resolved &&
		version === item.question &&
		deliveryReviewKind(item.question)
	);
}

/** Keep the screenshot as a document of this item and name it in the recorded feedback. */
export function trackerReviewScreenshot(item: TrackerItemSnapshot, body: TrackerItemInput) {
	if (body.review_screenshot === undefined) return {};
	const { answer, review_screenshot: screenshot, review_question: version } = body;
	if (
		!currentReview(item, version) ||
		typeof answer !== 'string' ||
		!answer.startsWith('Request changes\n') ||
		typeof screenshot !== 'string' ||
		!isReviewScreenshot(screenshot)
	)
		throw trackerItemError(
			'A screenshot must accompany a request for changes to the current review'
		);

	const kept = trackerAttachments(item.attachments);
	if (kept.length >= limits.count)
		throw trackerItemError('The review has no room for another attachment');
	const packed = storedTrackerAttachments([
		{
			kind: 'doc',
			title: 'Review screenshot',
			markdown: '# Review screenshot\n\n![Review screenshot](review-image)',
			images: { 'review-image': screenshot }
		}
	]);
	const [listing] = trackerAttachments(packed.attachments);
	const original = JSON.parse(item.attachment_docs ?? '{}') as Record<string, string>;
	const added = JSON.parse(packed.attachment_docs ?? '{}') as Record<string, string>;
	return {
		answer: `${answer}\nReview screenshot: /items/${item.id}/attachments/${listing.id}`,
		attachments: JSON.stringify([...kept, listing]),
		attachment_docs: JSON.stringify({ ...original, ...added })
	};
}
