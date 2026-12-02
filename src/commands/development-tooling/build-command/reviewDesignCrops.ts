// @harness-uid u_kw7hf3onif
import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { z } from 'zod';
import { ExpectedCliError } from '../../../core/errors';
import { proposeDesignPlan } from './designPlanProposal';
import { replaceCrop, modelPictures } from './designPlanPictures';
import { hasVisibleDetail } from './designCropSheet';
import { elementText, elementUnion } from './designCropCandidates';
import {
	cropContents,
	cropCuts,
	cropInside,
	cropProblem,
	reviewPrompt,
	selectionPrompt
} from './designCropFacts';
import type { Context, Label, Row } from './reviewDesignCrops.types';
import type { CropRect, Elements } from './designCropCandidates.types';
import type { CropProblem } from './designCropFacts.types';
import { table } from './buildOutput';
const selection = z.strictObject({
	items: z.array(z.strictObject({ name: z.string(), ids: z.array(z.string()).min(1) }))
});
const findings = z.strictObject({
	items: z.array(
		z.strictObject({ name: z.string(), problem: cropProblem, reason: z.string().min(4) })
	)
});
function allNames(items: { name: string }[], rows: Row[]) {
	if (items.length !== rows.length || items.some((x, i) => x.name !== rows[i].name))
		throw new ExpectedCliError('Return each exact part name once and in the supplied order.');
}
/** Pairs each row with the answer given under its name, if any. */
const named = <T extends { name: string }>(items: T[], rows: Row[]) =>
	rows.map((row) => items.find((x) => x.name === row.name));
/** Why code refuses a selection before any picture is cut. A held row keeps its prior crop. */
function selectionFault(elements: Elements, row: Row, ids: string[] | undefined, last: boolean) {
	if (!ids) return { hold: true, text: 'Select elements for ' + row.name + '.' };
	let rect: CropRect;
	try {
		rect = elementUnion(elements, ids);
	} catch (error) {
		if (!last || !(error instanceof ExpectedCliError)) throw error;
		return { hold: true, text: error.message };
	}
	const cuts = cropCuts(elements, rect),
		text: string[] = [];
	if (cuts.length)
		text.push(row.name + ' slices through: ' + cuts.join('; ') + '. Hold each whole.');
	const hold = row.crowded.some((wide) => !cropInside(rect, wide));
	if (hold) text.push('Keep ' + row.name + ' inside the rejected crop: it showed extra content.');
	return text.length ? { hold, text: text.join(' ') } : undefined;
}
async function selectElements(c: Context, rows: Row[], round: number) {
	if (!rows.length) return;
	const held = new Set<number>();
	const parts = rows.map((r) => ({
		name: r.name,
		description: r.description,
		priorIds: r.ids,
		failed: r.priorFailures
	}));
	const prompt = [selectionPrompt, 'Parts: ' + JSON.stringify(parts), elementText(c.elements)];
	const answer = await proposeDesignPlan(
		c.session,
		{
			stage: 'elements-' + round,
			rung: round,
			schema: selection,
			images: [],
			prompt: prompt.join('\n')
		},
		(r, last) => {
			// The last model's answer is used row by row: an incomplete one must not discard the review.
			if (!last) allNames(r.items, rows);
			held.clear();
			const faults = named(r.items, rows).map((item, i) => {
				const fault = selectionFault(c.elements, rows[i], item?.ids, last);
				if (fault?.hold) held.add(i);
				return fault?.text;
			});
			if (faults.some(Boolean) && !last)
				throw new ExpectedCliError(faults.filter(Boolean).join(' '));
		}
	);
	for (const [i, item] of named(answer.items, rows).entries()) {
		// A row no model selected acceptably keeps its prior crop, which is judged again.
		if (held.has(i) || !item) continue;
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
const box = ({ x, y, width, height }: CropRect) => ({ x, y, width, height });
/** What code alone can tell is wrong with a crop, before any model opinion counts. */
async function codeFinding(c: Context, row: Row) {
	const cuts = cropCuts(c.elements, box(row.picture));
	const blank = !(await hasVisibleDetail(c.page, row.picture));
	const reason = blank
		? 'Crop blank, near-uniform or too small to identify.'
		: 'The crop edge slices through: ' + cuts.join('; ');
	const problem: CropProblem = blank ? 'empty' : 'clipped';
	return blank || cuts.length ? { problem, reason } : undefined;
}
const unjudged = {
	problem: 'unchecked' as const,
	reason: 'The picture check returned no verdict for this crop.'
};
async function verify(c: Context, rows: Row[], round: number, offset: number) {
	const stage = 'vision-check-' + round + '-' + offset;
	const images = await modelPictures(
		c.page,
		rows.map((r) => r.picture),
		c.session.run,
		stage
	);
	const labels = rows.map(({ name, description, picture: p }) => ({
		name,
		description,
		contains: cropContents(c.elements, box(p))
	}));
	const response = await proposeDesignPlan(
		c.session,
		{
			stage,
			rung: round,
			schema: findings,
			images: images.map((i) => i.bytes),
			prompt: [reviewPrompt, 'Rows: ' + JSON.stringify(labels)].join('\n')
		},
		(r, last) => {
			if (!last) allNames(r.items, rows);
		}
	);
	for (const [i, item] of named(response.items, rows).entries()) {
		const row = rows[i],
			finding = (await codeFinding(c, row)) ?? item ?? unjudged;
		row.problem = finding.problem;
		row.ok = row.problem === 'none';
		row.reason = finding.reason;
		row.model = c.session.attempts.filter((a) => a.stage === stage).at(-1)!.model;
		if (!row.ok) row.priorFailures.push(row.problem + ': ' + row.reason);
		if (row.problem === 'extra') row.crowded.push(box(row.picture));
	}
}
/** Checks crops five to a call, four calls at a time; every call ends before a failure is raised. */
async function verifyAll(c: Context, pending: Row[], round: number) {
	const starts = pending.map((_, i) => i).filter((i) => i % 5 === 0);
	for (let n = 0; n < starts.length; n += 4) {
		const calls = starts.slice(n, n + 4).map((i) => verify(c, pending.slice(i, i + 5), round, i));
		const failed = (await Promise.allSettled(calls)).find((r) => r.status === 'rejected');
		if (failed) throw failed.reason;
	}
}
function receipt(r: Row) {
	const verdict = r.priorFailures.length ? 'fixed' : 'OK';
	return {
		name: r.name,
		image: r.picture.file,
		elementIds: r.ids,
		verdict: r.ok ? verdict : 'rejected',
		problem: r.problem,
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
		problem: 'empty',
		priorFailures: [],
		crowded: []
	}));
	for (let round = 0; round < 3; round++) {
		const pending = rows.filter((r) => !r.ok);
		if (!pending.length) break;
		await selectElements(
			c,
			pending.filter((r) => r.file !== c.board.file),
			round
		);
		await verifyAll(c, pending, round);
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
