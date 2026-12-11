// @harness-uid u_2q6d7hur2b
/** Only an explicit, dated passing verdict by an accepted reviewer qualifies. */
export function passedContractReview(value: unknown): boolean {
	if (Array.isArray(value)) return value.some(passedContractReview);
	if (typeof value === 'string') {
		return /(?:^|[·;,]\s*)(?:claude\s+)?(?:opus(?:\s+5\.5)?|(?:gemini\s+)?(?:4\s+)?neon)\s+\d{4}-\d{2}-\d{2}(?:T\S+)?\s+pass(?:\s*\([^)]*\))?(?:$|\s*[·;,])/i.test(
			value.trim()
		);
	}
	if (!value || typeof value !== 'object') return false;
	return passedReviewRecord(value as Record<string, unknown>);
}

function passedReviewRecord(review: Record<string, unknown>): boolean {
	const date = review.reviewed_at ?? review.date ?? review.reviewedAt;
	return (
		typeof review.reviewer === 'string' &&
		/^(?:claude[- ]?)?opus(?:[- ]5[.-]5)?$|^(?:gemini[- ](?:4[- ])?)?neon$/i.test(
			review.reviewer
		) &&
		review.verdict === 'pass' &&
		typeof date === 'string' &&
		/^\d{4}-\d{2}-\d{2}(?:T\S+)?$/.test(date) &&
		Number.isFinite(Date.parse(date))
	);
}
