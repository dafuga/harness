import type { JudgeImageProof, JudgeImageProofEntry } from './factoryRunUiJudgeImages.types';

function isRecord(v: unknown): v is Record<string, unknown> {
	return Boolean(v) && typeof v === 'object' && !Array.isArray(v);
}

export function extractJudgeImageProof(outputs: Record<string, unknown>): JudgeImageProof | undefined {
	const review = isRecord(outputs['part-review-result']) ? outputs['part-review-result'] : undefined;
	const raw = review && isRecord(review.judgeImageProof) ? review.judgeImageProof : undefined;
	if (!raw) return undefined;
	if (typeof raw.model !== 'string' || typeof raw.imageCount !== 'number' || !Array.isArray(raw.images)) {
		return undefined;
	}
	const details = Array.isArray(raw.visibleDetails)
		? raw.visibleDetails.filter((d): d is string => typeof d === 'string' && d.trim().length > 0)
		: [];
	return {
		model: raw.model,
		imageCount: raw.imageCount,
		images: raw.images as JudgeImageProofEntry[],
		visibleDetails: details
	};
}

function isValidImageProofEntry(img: unknown): boolean {
	return (
		isRecord(img) &&
		typeof img.sha256 === 'string' &&
		img.sha256.length >= 16 &&
		typeof img.width === 'number' &&
		typeof img.height === 'number' &&
		typeof img.viewport === 'string' &&
		typeof img.state === 'string'
	);
}

export function validateEyeReviewStepReceipt(receipt: Record<string, unknown>): { ok: boolean; reason?: string } {
	if (receipt.stepId !== 'test-part-and-eye-review' || receipt.status !== 'passed') return { ok: true };
	const raw = isRecord(receipt.judgeImageProof) ? receipt.judgeImageProof : undefined;
	if (!raw) return { ok: false, reason: 'Passed test-part-and-eye-review receipt is missing judgeImageProof' };
	if (typeof raw.model !== 'string' || !raw.model.trim()) return { ok: false, reason: 'judgeImageProof missing model' };
	if (typeof raw.imageCount !== 'number' || raw.imageCount < 1 || !Array.isArray(raw.images) || raw.images.length !== raw.imageCount) {
		return { ok: false, reason: 'judgeImageProof must record imageCount >= 1 matching images.length' };
	}
	if (!raw.images.every(isValidImageProofEntry)) {
		return { ok: false, reason: 'judgeImageProof image entry missing sha256/width/height/viewport/state' };
	}
	if (!Array.isArray(raw.visibleDetails) || !raw.visibleDetails.some((d) => typeof d === 'string' && d.trim().length > 0)) {
		return { ok: false, reason: 'judgeImageProof missing judge visibleDetails' };
	}
	return { ok: true };
}
