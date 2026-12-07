// @harness-uid u_kw7hf3onif
import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { z } from 'zod';
import { ExpectedCliError } from '../../../core/errors';
import { proposeDesignPlan } from './designPlanProposal';
import { enlargedNote, modelPictures } from './designPlanPictures';
import { hasVisibleDetail } from './designCropSheet';
import { cropCuts, cropFacts, cropProblem, reviewPrompt } from './designCropFacts';
import { allNames, named, selectElements } from './selectDesignCrops';
import { partPictureFinding } from './partPictureFault';
import { duplicatePictureFaults } from './duplicatePartPicture';
import type { Context, Label, Pass, Row } from './reviewDesignCrops.types';
import type { CropRect } from './designCropCandidates.types';
import type { CropProblem } from './designCropFacts.types';
import { table } from './buildOutput';
import { resolveVisionBatches } from './planStageMerge';
import { isWrappedSectionContainer } from './wrapperFrameCrop';
/** Each attempt tries Haiku max twice with error feedback before resetting the crop pick. */
const ladder = [0, 0];
/** How often a part still rejected after the ladder is started again from nothing. */
const retries = 2;
const findings = z.strictObject({
	items: z.array(
		z.strictObject({ name: z.string(), problem: cropProblem, reason: z.string().min(4) })
	)
});
const box = ({ x, y, width, height }: CropRect) => ({ x, y, width, height });
/** What code alone can tell is wrong with a crop, before any model opinion counts. */
async function codeFinding(c: Context, row: Row) {
	if (row.file !== c.board.file && (!row.ids.length || row.picture.file !== row.file))
		return {
			problem: 'empty' as const,
			reason: 'No valid element selection was cropped for this part.'
		};
	const cuts = cropCuts(c.elements, row.boxes);
	const blank = !(await hasVisibleDetail(c.page, row.picture));
	const reason = blank
		? 'Crop blank, near-uniform or too small to identify.'
		: 'The crop edge slices through: ' + cuts.join('; ');
	const problem: CropProblem = blank ? 'empty' : 'clipped';
	return blank || cuts.length ? { problem, reason } : undefined;
}
/**
 * What the scripted plan check would refuse in a crop the reviewer passes: the part goes back to the
 * picker with that reason while models are left to try, instead of ending the finished plan.
 */
function placeFinding(c: Context, row: Row) {
	if (!row.ids.length) return undefined;
	const part = { ...box(row.picture), name: row.name, ids: row.ids, separate: row.separate };
	return partPictureFinding(c.elements, part, c.board);
}
/** For a section of the page, the boxes cut for the other sections; nothing for a shared part or the page itself. */
function otherSections(parts: Row[], row: Row) {
	const section = (part: Row) => part.file.startsWith('main-');
	if (!section(row)) return undefined;
	return parts.filter((p) => p !== row && section(p) && p.ids.length).flatMap((p) => p.boxes);
}
const unjudged = {
	problem: 'unchecked' as const,
	reason: 'The picture check returned no verdict for this crop.'
};
/** Settles a crop verdict: code checks override a pass, and failures feed back into the next pick. */
async function settleFinding(
	c: Context,
	row: Row,
	item: { problem: CropProblem; reason: string } | undefined
) {
	const seen = (await codeFinding(c, row)) ?? item ?? unjudged;
	if (
		seen.problem === 'extra' &&
		isWrappedSectionContainer(c.elements, row, c.parts ?? [row], c.board)
	)
		return (
			placeFinding(c, row) ?? {
				problem: 'none' as const,
				reason: 'Painted wrapper frame container includes its own section contents.'
			}
		);
	return (seen.problem === 'none' ? placeFinding(c, row) : undefined) ?? seen;
}
async function verify(c: Context, rows: Row[], pass: Pass, offset: number) {
	const stage = 'vision-check-' + pass.index + '-' + offset;
	const pictures = rows.map((r) => r.picture);
	const images = await modelPictures(c.page, pictures, c.session.run, stage);
	const labels = rows.map((row, i) => ({
		name: row.name,
		description: row.description,
		...cropFacts(c.elements, row.boxes, row.ids, otherSections(c.parts ?? rows, row)),
		enlarged: images[i].enlarged
	}));
	const enlarged = labels.find((label) => label.enlarged)?.enlarged;
	const notes = enlarged ? [enlargedNote(enlarged)] : [];
	const response = await proposeDesignPlan(
		c.session,
		{
			stage,
			rung: pass.rung,
			schema: findings,
			images: images.map((i) => i.bytes),
			prompt: [reviewPrompt, ...notes, 'Rows: ' + JSON.stringify(labels)].join('\n')
		},
		(r, last) => {
			if (!last) allNames(r.items, rows);
		}
	);
	const model = c.session.attempts.filter((a) => a.stage === stage).at(-1)!.model;
	for (const [i, item] of named(response.items, rows).entries()) {
		const row = rows[i];
		const finding = await settleFinding(c, row, item);
		row.problem = finding.problem;
		row.ok = row.problem === 'none';
		row.reason = finding.reason;
		row.model = model;
		if (!row.ok) row.priorFailures.push(row.problem + ': ' + row.reason);
		if (row.problem === 'extra') row.crowded.push(box(row.picture));
	}
}
/** Checks crops in bounded batches (<=2 for large screens, up to 5 for small fixtures), four calls at a time. */
async function verifyAll(c: Context, pending: Row[], pass: Pass) {
	const batches = await resolveVisionBatches(pending, c.session.input.replies, pass.index);
	for (let n = 0; n < batches.length; n += 4) {
		const calls = batches.slice(n, n + 4).map((b) => verify(c, b.rows, pass, b.offset));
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
		separate: r.separate,
		verdict: r.ok ? verdict : 'rejected',
		problem: r.problem,
		reason: r.reason,
		model: r.model,
		sha256: r.picture.sha256,
		priorFailures: r.priorFailures,
		retries: r.retries
	};
}
/** One row per attempt of every part that needed an automatic retry. */
function retryTable(rows: Row[]) {
	const tried = rows.filter((r) => r.retries.length);
	if (!tried.length) return 'No part needed an automatic retry.';
	const name = (n: number) => (n ? 'retry ' + n : 'first try');
	const lines = tried.flatMap((r) => [
		...r.retries.map((t) => [r.name, name(t.attempt - 1), 'rejected', t.reason, t.model]),
		[r.name, name(r.retries.length), r.ok ? 'passed' : 'rejected', r.reason, r.model]
	]);
	return table(['Part', 'Attempt', 'Result', 'Reason', 'Model'], lines);
}
async function saveReview(run: string, rows: Row[]) {
	const visual = rows.map(receipt);
	await writeFile(join(run, 'visual-review.json'), JSON.stringify(visual, null, 2) + '\n');
	const crops = table(
		['Component', 'Verdict', 'Visual finding', 'Image'],
		visual.map((v) => [v.name, v.verdict, v.reason, '[' + v.image + '](' + v.image + ')'])
	);
	await writeFile(join(run, 'crop-review.md'), crops + '\n\n' + retryTable(rows) + '\n');
	return visual;
}
/** Re-opens any passed part whose picture duplicates another same-kind part so the picker separates them. */
function flagDuplicateCrops(parts: Row[], boardFile: string, elements: Context['elements']) {
	const okRows = parts.filter((r) => r.ok && r.file !== boardFile);
	const pictured = okRows.map((r) => ({
		...r.picture,
		name: r.name,
		file: r.file,
		usedBy: r.usedBy,
		ids: r.ids
	}));
	const byName = new Map(okRows.map((r) => [r.name, r]));
	for (const fault of duplicatePictureFaults(pictured, elements, { crossKind: false })) {
		const row = byName.get(fault.part);
		if (!row) continue;
		Object.assign(row, { ok: false, problem: 'unrelated', reason: fault.reason });
		row.priorFailures.push('unrelated: ' + fault.reason);
	}
}
/** Selects and checks the rows still open, once, starting at one model of the ladder. */
async function runPass(c: Context, pending: Row[], pass: Pass) {
	const cut = pending.filter((r) => r.file !== c.board.file);
	await selectElements(c, cut, pass);
	await verifyAll(c, pending, pass);
	flagDuplicateCrops(c.parts ?? pending, c.board.file, c.elements);
	const failures = (c.parts ?? pending).filter((r) => !r.ok).map(receipt);
	await writeFile(
		join(c.session.run, 'content-check-' + pass.index + '.json'),
		JSON.stringify({ passed: !failures.length, failures }, null, 2) + '\n'
	);
}
/**
 * Cuts and checks a picture for every part. A part still rejected after the model ladder is
 * started again from nothing with its rejection reasons, while passed parts are kept; after
 * the last retry the review fails closed with its tables written.
 */
export async function reviewDesignCrops(c: Context, labels: Label[]) {
	const rows: Row[] = labels.map((l) => ({
		...l,
		ids: [],
		separate: false,
		boxes: [box(c.board)],
		picture: { ...c.board, name: l.name },
		reason: '',
		model: '',
		ok: false,
		problem: 'empty',
		priorFailures: [],
		crowded: [],
		retries: []
	}));
	let index = 0;
	for (let attempt = 0; attempt <= retries; attempt++) {
		for (const row of rows.filter((r) => attempt && !r.ok)) {
			row.retries.push({ attempt, reason: row.reason, model: row.model });
			Object.assign(row, { ids: [], separate: false, crowded: [] });
		}
		for (const rung of ladder) {
			const pending = rows.filter((r) => !r.ok);
			if (pending.length) await runPass({ ...c, parts: rows }, pending, { index: index++, rung });
		}
	}
	const visual = await saveReview(c.session.run, rows);
	const failed = visual.filter((r) => r.verdict === 'rejected');
	if (failed.length)
		throw new ExpectedCliError(
			'Visual verification failed: ' +
				failed.map((r) => r.name + ' — ' + r.reason).join('; ') +
				' (after ' +
				retries +
				' automatic retries)'
		);
	return { pictures: rows.map((r) => r.picture), visual };
}
