// @harness-uid u_kw7hf3onif
import { createHash } from 'node:crypto';
import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { z } from 'zod';
import { ExpectedCliError } from '../../../core/errors';
import { reviewChecklist, reviewItems, reviewPrompt } from './designReviewChecklist';
import type {
	DrawingReview,
	RenderedShot,
	ReviewAsked,
	ReviewFailure,
	ReviewItemId,
	ReviewStep,
	ReviewSubject
} from './designDrawingReview.types';
import type { DrawTools } from './designFromReferences.types';
import { measuredCall, spentUsd } from './designMeasuredCall';
import type { ReferenceLayout } from './designReferenceArtboards.types';
import type { Checked, DrawSession, ReferenceRung } from './designReferenceDrawing.types';
import { shrunkPictures } from './designReferenceRender';

/** Haiku reviews first; a fail verdict or a failed call of it goes to Sonnet, which decides. */
export const reviewRungs: readonly ReferenceRung[] = ['haiku', 'sonnet'];

/** One answer per checklist item; `pass` is false only where the reviewer points at a defect. */
export const reviewAnswer = z.object({
	items: z
		.array(
			z.object({
				id: z.enum(reviewChecklist.map((item) => item.id) as [ReviewItemId, ...ReviewItemId[]]),
				pass: z.boolean(),
				reason: z.string().trim().max(1000).default('')
			})
		)
		.min(1)
		.max(reviewChecklist.length * 2)
});

/** A reason is fed back to the next try and kept in the receipt, so only its start is kept. */
const longestReason = 240;

/** The failed items of an answer; an asked item it leaves out makes the answer unreadable. */
function failedItems(data: unknown, ids: ReviewItemId[]): ReviewFailure[] {
	const { items } = reviewAnswer.parse(data);
	const missing = ids.filter((id) => !items.some((item) => item.id === id));
	if (missing.length) throw new ExpectedCliError('the answer lacks ' + missing.join(', ') + '.');
	return items
		.filter((item) => !item.pass && ids.includes(item.id))
		.map(({ id, reason }) => ({ id, reason: reason.slice(0, longestReason) || 'no reason given' }));
}

/** One review call, kept as a receipt and a step file whatever it found. */
async function reviewCall(session: DrawSession, step: ReviewStep, rung: ReferenceRung) {
	const reviews = (session.reviews ??= []);
	const review = reviews.filter((made) => made.layout === step.layout).length + 1;
	const label = 'Design review: ' + step.layout;
	const { call, data } = await measuredCall(session, rung, {
		...step,
		label,
		schema: reviewAnswer
	});
	const { outcome, ...took } = call;
	const receipt: DrawingReview = {
		layout: step.layout,
		attempt: step.attempt,
		review,
		...took,
		verdict: outcome,
		failed: []
	};
	if (outcome === 'passed')
		try {
			receipt.failed = failedItems(data, step.ids);
			if (receipt.failed.length) receipt.verdict = 'failed';
		} catch (error) {
			if (!(error instanceof z.ZodError || error instanceof ExpectedCliError)) throw error;
			receipt.verdict = 'call failed';
			receipt.reason = 'the answer could not be read: ' + error.message;
		}
	reviews.push(receipt);
	console.error('Design review receipt: ' + JSON.stringify(receipt));
	const images = step.images.map((image) => createHash('sha256').update(image).digest('hex'));
	const inputs = { prompt: step.prompt, images };
	await writeFile(
		join(session.run, 'step-review-' + step.layout + '-' + review + '.json'),
		JSON.stringify({ inputs, measurement: receipt, output: data }, null, 2) + '\n'
	);
	return receipt;
}

/** A picture as the shrinking step reads it; a screenshot is a PNG, whose header holds its size. */
const pictured = (bytes: Buffer, path: string) => ({
	path,
	bytes,
	sha256: '',
	width: bytes.readUInt32BE(16),
	height: bytes.readUInt32BE(20)
});

/** Shrink the drawing and its comparison picture on their own so the drawing keeps full size. */
async function reviewPictures(
	{ session, browser }: DrawTools,
	asked: ReviewAsked,
	ids: ReviewItemId[]
) {
	const prefix = 'review-' + asked.layout + '-' + asked.attempt;
	const shrink = (bytes: Buffer, name: string) =>
		shrunkPictures(browser, [pictured(bytes, 'artboard' + name + '.png')], {
			run: session.run,
			prefix: prefix + name
		});
	const images = await shrink(asked.picture, '');
	let beside: Buffer | undefined;
	if (ids.includes('matches-desktop')) beside = asked.desktop;
	else if (ids.includes('navigation-present')) beside = asked.style;
	if (beside) images.push(...(await shrink(beside, '-beside')));
	return images;
}

/**
 * Review one drawing that passed its measured checks: a second model looks at its picture and
 * answers the checklist. A pass of Haiku is accepted; anything else goes to Sonnet, whose verdict
 * decides. A confirmed fail throws what the next try must correct. A review that the budget
 * refuses, or that no reviewer could make, returns why the run must stop: it never passes.
 */
export async function reviewDrawing(tools: DrawTools, asked: ReviewAsked): Promise<Checked> {
	const { session } = tools;
	const { layout, attempt } = asked;
	const exhausted = { blocked: 'Design budget exhausted before the ' + layout + ' review.' };
	if (session.budget - spentUsd(session) <= 0) return exhausted;
	const items = reviewItems(asked);
	const ids = items.map((item) => item.id);
	const images = await reviewPictures(tools, asked, ids);
	const step = { layout, attempt, prompt: reviewPrompt(asked, items), images, ids };
	let last: DrawingReview | undefined;
	for (const rung of reviewRungs) {
		if (session.budget - spentUsd(session) <= 0) return exhausted;
		last = await reviewCall(session, step, rung);
		if (last.verdict === 'passed') return undefined;
		if (last.verdict === 'not started')
			return { blocked: layout + ' review: the review call never started. ' + last.reason };
	}
	if (last?.verdict === 'failed')
		throw new ExpectedCliError(
			'review failed: ' + last.failed.map((item) => item.id + ': ' + item.reason).join('; ')
		);
	return { blocked: layout + ' review: no reviewer could judge the drawing. ' + last?.reason };
}

/**
 * The reviews of one run: each drawing is judged beside what it is held against, and the picture
 * of the desktop drawing that passed is kept for the review of the phone.
 */
export function drawingReviewer(
	tools: DrawTools,
	subject: ReviewSubject
): (layout: ReferenceLayout, attempt: number, shot: RenderedShot) => Promise<Checked> {
	let desktop: Buffer | undefined;
	return async (layout: ReferenceLayout, attempt: number, shot: RenderedShot): Promise<Checked> => {
		const halt = await reviewDrawing(tools, { ...subject, ...shot, layout, attempt, desktop });
		if (!halt && layout === 'desktop') desktop = shot.picture;
		return halt;
	};
}

/** The review calls of a run as the rows of its receipt table. @pure */
export function reviewRows(reviews: DrawingReview[]): string[] {
	if (reviews.length === 0) return [];
	const failed = (review: DrawingReview) => {
		const names = review.failed.map((item) => item.id).join(', ');
		return names || (review.reason ?? '');
	};
	return [
		'',
		'Review | Drawing | Model | Verdict | USD | Minutes | Failed',
		'--- | --- | --- | --- | --- | --- | ---',
		...reviews.map((r) =>
			[
				r.layout + ' ' + r.review,
				r.layout + ' ' + r.attempt,
				r.model,
				r.verdict,
				r.costUsd.toFixed(3),
				r.minutes.toFixed(1),
				failed(r)
			].join(' | ')
		)
	];
}
