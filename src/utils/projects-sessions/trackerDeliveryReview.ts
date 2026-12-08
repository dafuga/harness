// @harness-uid u_qtf7auccf6
import { trackerAttachmentLimits } from './trackerAttachmentLimits';

export const reviewScreenshotMax = trackerAttachmentLimits.imageChars;

export function isReviewScreenshot(image: string): boolean {
	return (
		image.length <= reviewScreenshotMax &&
		/^data:image\/(?:png|jpeg|webp);base64,[A-Za-z0-9+/]+={0,2}$/.test(image)
	);
}

/** A versioned review question lets Tracker reject answers made for earlier artifacts. */
export function deliveryReviewKind(question: string | null | undefined): 'design' | 'plan' | null {
	const found = /^Review the (design|plan) \([a-f0-9]{12}\)\?$/.exec(question ?? '');
	if (!found) return null;
	return found[1] === 'design' ? 'design' : 'plan';
}

export const trackerDeliveryReview = deliveryReviewKind;

/** Linked canvases and factory designs always point to an immutable source revision. */
export function pinnedDesignSource(url: string | undefined) {
	const match =
		url &&
		/^https:\/\/github\.com\/([a-z\d_.-]+\/[a-z\d_.-]+)\/tree\/([a-f\d]{40})\/designs\/(factories\/[A-Za-z][A-Za-z\d_-]{0,63}|[a-z\d][a-z\d-]{0,63})\/?$/i.exec(
			url
		);
	if (!match) return null;
	const [, repo, commit, name] = match;
	return { repo: repo.toLowerCase(), commit: commit.toLowerCase(), name };
}
