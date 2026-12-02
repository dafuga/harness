// @harness-uid u_kw7hf3onif
import { writeFile, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { z } from 'zod';
import type { Page } from '@playwright/test';
import { ExpectedCliError } from '../../../core/errors';
import { proposeDesignPlan, type stageSession } from './designPlanProposal';
import { modelPictures, replaceCrop, type DesignPicture } from './designPlanPictures';
import { hasVisibleDetail, alternativeSheet } from './designCropSheet';
import { cropAlternatives, cutsText, type renderedCropBoxes } from './designCropCandidates';

type Session = ReturnType<typeof stageSession>;
type Row = {
	name: string;
	description: string;
	picture: DesignPicture;
	original: DesignPicture;
	reason: string;
	model: string;
	ok: boolean;
	rejected: string[];
};
type Context = {
	page: Page;
	session: Session;
	board: DesignPicture;
	boxes: Awaited<ReturnType<typeof renderedCropBoxes>>;
};
const findings = z.object({
	items: z.array(z.object({ row: z.number().int(), ok: z.boolean(), reason: z.string().min(4) }))
});
const choices = z.object({
	items: z.array(
		z.object({
			row: z.number().int(),
			choice: z.number().int().nonnegative(),
			reason: z.string().min(4)
		})
	)
});
function order(rows: { row: number }[], count: number) {
	if (rows.length !== count || rows.some((r, i) => r.row !== i + 1))
		throw new ExpectedCliError('Review every numbered image once and return the rows in order.');
}
function summary(rows: Row[]) {
	return JSON.stringify(
		rows.map((r, i) => ({ row: i + 1, name: r.name, description: r.description }))
	);
}
async function attachments(ctx: Context, pictures: DesignPicture[], stage: string) {
	return (await modelPictures(ctx.page, pictures, ctx.session.run, stage)).map((p) => p.bytes);
}
async function verifyBatch(ctx: Context, rows: Row[], stage: string) {
	const images = await attachments(ctx, [ctx.board, ...rows.map((r) => r.picture)], stage);
	const answer = await proposeDesignPlan(
		ctx.session,
		{
			stage,
			schema: findings,
			images,
			prompt: [
				'Inspect each crop independently. The first image is the approved primary page for orientation; the following images are the actual crops in numbered row order. A row explicitly named for the entire page must show the entire primary artboard. Compare that row with the first image and accept a complete visible match.',
				'Judge the pixels in each crop. Accept only when the entire named component is identifiable, including its text, icon and edges. A singular card must show one complete card with title, content and boundaries. A recognizable fragment is a failure. Reject any truncated word or clipped defining icon. Reject a single-card crop that spans adjacent partial cards. For a meter look for the meter itself, for a chip its contents, for an action the visible control. Reject blank areas, unrelated text, chopped controls, unidentifiable fragments, or a broad section used to stand for a small part. Check the identity of the named component. An intact representative instance suffices. Rows or cards can vary in content. Use the description for context and judge only the visible instance. Do not require evidence of interaction or every variant. Give a specific visual observation, independent of the proposed description. Never use the overview to excuse a wrong crop.',
				'Rows: ' + summary(rows)
			].join('\n')
		},
		(a) => order(a.items, rows.length)
	);
	for (const [i, item] of answer.items.entries()) {
		const r = rows[i],
			detail = await hasVisibleDetail(ctx.page, r.picture);
		const clipped = r.picture.file !== ctx.board.file && cutsText(r.picture, ctx.boxes.ink);
		r.ok = detail && !clipped && item.ok;
		r.reason = detail ? item.reason : 'Crop blank, near-uniform or too small to identify.';
		if (clipped) r.reason = 'Crop edge crosses text on the approved artboard.';
		r.model = ctx.session.attempts.at(-1)!.model;
		if (!r.ok) r.rejected.push(r.reason);
	}
}
async function chooseBatch(ctx: Context, rows: Row[], stage: string, round: number) {
	const menus = rows.map((r) => cropAlternatives(ctx.boxes, r, ctx.board));
	const sheets = [];
	for (const [i, rects] of menus.entries()) {
		if (!rects.length) throw new ExpectedCliError('No visible alternatives for ' + rows[i].name);
		const choices = rects.slice(0, round === 1 ? 12 : 27);
		sheets.push(
			await alternativeSheet(ctx.page, ctx.board, choices, {
				run: ctx.session.run,
				file: stage + '-sheet-' + i + '.png'
			})
		);
	}
	const images = await attachments(ctx, sheets, stage);
	const reply = await proposeDesignPlan(
		ctx.session,
		{
			stage,
			schema: choices,
			images,
			prompt: [
				'Select the picture that best shows each named part. Each attached contact sheet belongs to one row, in order. Examine the actual pixels. Choose a numbered panel showing a complete representative example. Prefer a tight, easily identifiable crop. Reject unrelated controls, headings adjacent to chips, empty rectangles and neighboring text in place of a meter. Choose 0 if none is suitable.',
				'Rows: ' + summary(rows),
				'Previous visual findings: ' + JSON.stringify(rows.map((r) => r.reason))
			].join('\n')
		},
		(a) => {
			order(a.items, rows.length);
			if (a.items.some((v, i) => v.choice > Math.min(menus[i].length, round === 1 ? 12 : 27)))
				throw new ExpectedCliError('Choose only a numbered panel from its own sheet.');
		}
	);
	for (const [i, item] of reply.items.entries()) {
		const r = rows[i],
			which = item.choice - 1;
		if (which < 0) {
			r.reason = item.reason;
			continue;
		}
		if (r.picture.file === r.original.file && r.picture.sha256 === r.original.sha256)
			await writeFile(join(ctx.session.run, 'original-' + r.original.file), r.original.bytes);
		r.picture = await replaceCrop(
			ctx.page,
			ctx.board,
			{ rect: menus[i][which], name: r.name, file: r.original.file },
			ctx.session.run
		);
	}
}
async function review(ctx: Context, rows: Row[]) {
	for (let i = 0; i < rows.length; i += 5)
		await verifyBatch(ctx, rows.slice(i, i + 5), 'vision-check-0-' + i);
	for (let round = 1; round <= 2; round++) {
		const failed = rows.filter((r) => !r.ok);
		if (!failed.length) return;
		const parts = failed.filter((r) => r.original.file !== ctx.board.file);
		for (let i = 0; i < parts.length; i += 2)
			await chooseBatch(ctx, parts.slice(i, i + 2), 'vision-select-' + round + '-' + i, round);
		for (let i = 0; i < failed.length; i += 5)
			await verifyBatch(ctx, failed.slice(i, i + 5), 'vision-check-' + round + '-' + i);
	}
}
export async function reviewDesignCrops(
	ctx: Context,
	pictures: DesignPicture[],
	labels: { name: string; description: string }[]
) {
	const rows: Row[] = pictures.map((p, i) => ({
		name: p.name,
		description: labels[i].description,
		picture: p,
		original: p,
		ok: false,
		reason: '',
		model: '',
		rejected: []
	}));
	await review(ctx, rows);
	const visual = rows.map((r) => ({
		name: r.name,
		image: r.picture.file,
		verdict: visualVerdict(r),
		reason: r.reason,
		model: r.model,
		sha256: r.picture.sha256,
		priorFailures: r.rejected
	}));
	await writeFile(
		join(ctx.session.run, 'visual-review.json'),
		JSON.stringify(visual, null, 2) + '\n'
	);
	await writeReviewTable(ctx.session.run, visual);
	const failures = visual.filter((r) => r.verdict === 'rejected');
	if (failures.length) {
		await rm(join(ctx.session.run, 'plan.txt'), { force: true });
		throw new ExpectedCliError(
			'Visual verification failed: ' + failures.map((r) => r.name + ' — ' + r.reason).join('; ')
		);
	}
	return { pictures: rows.map((r) => r.picture), visual };
}

function visualVerdict(r: Row) {
	if (!r.ok) return 'rejected';
	return r.original.sha256 === r.picture.sha256 ? 'OK' : 'fixed';
}

async function writeReviewTable(
	run: string,
	visual: { name: string; image: string; reason: string; verdict: string }[]
) {
	const cell = (value: string) => value.replaceAll('|', '&#124;').replace(/\s+/g, ' ').trim();
	const table = [
		'| Component | Verdict | Visual finding | Image |',
		'| --- | --- | --- | --- |',
		...visual.map(
			(v) =>
				'| ' +
				cell(v.name) +
				' | ' +
				v.verdict +
				' | ' +
				cell(v.reason) +
				' | [' +
				v.image +
				'](' +
				v.image +
				') |'
		)
	];
	await writeFile(join(run, 'crop-review.md'), table.join('\n') + '\n');
}
