// @harness-uid u_kw7hf3onif
import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { z } from 'zod';
import type { Page } from '@playwright/test';
import { ExpectedCliError } from '../../../core/errors';
import { proposeDesignPlan, type stageSession } from './designPlanProposal';
import { replaceCrop, modelPictures, type DesignPicture } from './designPlanPictures';
import { hasVisibleDetail } from './designCropSheet';
import { elementText, elementUnion, type Elements } from './designCropCandidates';
import { table } from './buildOutput';
type Context = {
	page: Page;
	board: DesignPicture;
	elements: Elements;
	session: ReturnType<typeof stageSession>;
};
type Label = { name: string; description: string; file: string };
type Row = Label & {
	ids: string[];
	picture: DesignPicture;
	reason: string;
	model: string;
	ok: boolean;
	priorFailures: string[];
};
const selection = z.strictObject({
	items: z.array(z.strictObject({ name: z.string(), ids: z.array(z.string()).min(1) }))
});
const findings = z.strictObject({
	items: z.array(z.strictObject({ name: z.string(), ok: z.boolean(), reason: z.string().min(4) }))
});
function allNames(items: { name: string }[], rows: Row[]) {
	if (items.length !== rows.length || items.some((x, i) => x.name !== rows[i].name))
		throw new ExpectedCliError('Return each exact part name once and in the supplied order.');
}
async function selectElements(c: Context, rows: Row[], round: number) {
	if (!rows.length) return;
	const parts = rows.map((r) => ({
		name: r.name,
		description: r.description,
		priorIds: r.ids,
		failed: r.priorFailures
	}));
	const answer = await proposeDesignPlan(
		c.session,
		{
			stage: 'elements-' + round,
			rung: round,
			schema: selection,
			images: [],
			prompt: [
				'Select rendered elements for every named part in order. Return only IDs from the primary artboard. Select the complete enclosing element for a single component. For a group, select all members or its first and last boundaries: the exact union of their rectangles will be captured. For a repeated part select one complete representative instance. Use its visible accessible label, text and parentage. A clickable transparent overlay alone does not identify a visible control. The first column is the ID. Never give coordinates.',
				'Parts: ' + JSON.stringify(parts),
				elementText(c.elements)
			].join('\n')
		},
		(r) => {
			allNames(r.items, rows);
			for (const item of r.items) elementUnion(c.elements, item.ids);
		}
	);
	for (const [i, item] of answer.items.entries()) {
		const row = rows[i];
		row.ids = item.ids;
		row.picture = await replaceCrop(
			c.page,
			c.board,
			{ name: row.name, file: row.file, rect: elementUnion(c.elements, item.ids) },
			c.session.run
		);
	}
}
async function verify(c: Context, rows: Row[], round: number, offset: number) {
	const stage = 'vision-check-' + round + '-' + offset;
	const images = await modelPictures(
		c.page,
		rows.map((r) => r.picture),
		c.session.run,
		stage
	);
	const labels = rows.map((r) => ({ name: r.name, description: r.description }));
	const response = await proposeDesignPlan(
		c.session,
		{
			stage,
			rung: round,
			schema: findings,
			images: images.map((i) => i.bytes),
			prompt: [
				'Inspect each crop independently. One image per row, in order. Judge only the pixels in that image. Can you identify the entire named component? Reject empty, nearly uniform, clipped and unrelated content. A title beside a chip cannot stand for the chip. A meter must contain its visible track; a card or section must contain its body. An intact representative instance suffices. Rendered small icons may be valid when the actual shape is clear. State what is visible.',
				'Rows: ' + JSON.stringify(labels)
			].join('\n')
		},
		(r) => allNames(r.items, rows)
	);
	for (const [i, item] of response.items.entries()) {
		const row = rows[i],
			detail = await hasVisibleDetail(c.page, row.picture);
		row.ok = item.ok && detail;
		row.reason = detail ? item.reason : 'Crop blank, near-uniform or too small to identify.';
		row.model = c.session.attempts.at(-1)!.model;
		if (!row.ok) row.priorFailures.push(row.reason);
	}
}
function receipt(r: Row) {
	const verdict = r.priorFailures.length ? 'fixed' : 'OK';
	return {
		name: r.name,
		image: r.picture.file,
		elementIds: r.ids,
		verdict: r.ok ? verdict : 'rejected',
		reason: r.reason,
		model: r.model,
		sha256: r.picture.sha256,
		priorFailures: r.priorFailures
	};
}
export async function reviewDesignCrops(c: Context, labels: Label[]) {
	const rows: Row[] = labels.map((l) => ({
		...l,
		ids: [],
		picture: { ...c.board, name: l.name },
		reason: '',
		model: '',
		ok: false,
		priorFailures: []
	}));
	for (let round = 0; round < 3; round++) {
		const pending = rows.filter((r) => !r.ok);
		if (!pending.length) break;
		await selectElements(
			c,
			pending.filter((r) => r.file !== c.board.file),
			round
		);
		for (let i = 0; i < pending.length; i += 5) await verify(c, pending.slice(i, i + 5), round, i);
		const failures = pending.filter((r) => !r.ok).map(receipt);
		await writeFile(
			join(c.session.run, 'content-check-' + round + '.json'),
			JSON.stringify({ passed: !failures.length, failures }, null, 2) + '\n'
		);
	}
	const visual = rows.map(receipt);
	await writeFile(
		join(c.session.run, 'visual-review.json'),
		JSON.stringify(visual, null, 2) + '\n'
	);
	await writeFile(
		join(c.session.run, 'crop-review.md'),
		table(
			['Component', 'Verdict', 'Visual finding', 'Image'],
			visual.map((v) => [v.name, v.verdict, v.reason, '[' + v.image + '](' + v.image + ')'])
		) + '\n'
	);
	const failed = visual.filter((r) => r.verdict === 'rejected');
	if (failed.length)
		throw new ExpectedCliError(
			'Visual verification failed: ' + failed.map((r) => r.name + ' — ' + r.reason).join('; ')
		);
	return { pictures: rows.map((r) => r.picture), visual };
}
