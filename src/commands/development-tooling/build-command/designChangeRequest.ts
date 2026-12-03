// @harness-uid u_kw7hf3onif
import { z } from 'zod';
import { ExpectedCliError } from '../../../core/errors';
import type { BuildOptions } from './buildStages.types';
import type { ApprovedBoard, ChangedDesign, ChangeEdits } from './designChange.types';
import { rungsFrom } from './designReferenceDrawing';

/**
 * What a model answers: the pieces of the approved HTML to replace. Everything it does not name
 * stays byte for byte, and a long artboard needs no long answer.
 */
export const changeEdits = z.object({
	edits: z.array(z.object({ find: z.string().min(1), replace: z.string() })).max(40)
});

/** The approved HTML with each edit applied; a piece that is not there exactly once is refused. @pure */
export function editedHtml(html: string, answer: ChangeEdits): string {
	const { edits } = answer;
	let changed = html;
	for (const [i, { find, replace }] of edits.entries()) {
		const times = html.split(find).length - 1;
		if (times !== 1 || !changed.includes(find))
			throw new ExpectedCliError(
				'edit ' +
					(i + 1) +
					': its "find" text ' +
					(times ? 'occurs ' + times + ' times' : 'is not') +
					' in the approved artboard, or overlaps another edit: quote one exact piece that occurs once.'
			);
		changed = changed.replace(find, () => replace);
	}
	return changed;
}

/** The change in words and the spend allowed; other drawing inputs are refused. */
export function changeAsked(options: BuildOptions): { change: string; budget: number } {
	const others = [options.reference, options.style, options.content, options.goal, options.from];
	if (others.some((given) => (Array.isArray(given) ? given.length : given)))
		throw new ExpectedCliError(
			'--change redraws the approved design with one change; it takes no --reference, --style, --content, --goal or --from.'
		);
	const change = (options.change ?? '').replace(/\s+/g, ' ').trim();
	if (!change) throw new ExpectedCliError('--change needs the change in words.');
	const budget = Number(options.budgetUsd ?? 3);
	if (!Number.isFinite(budget) || budget <= 0)
		throw new ExpectedCliError('Design budget must be positive.');
	rungsFrom(options.model, 'desktop');
	return { change, budget };
}

/** What a model is asked: the approved artboard, the change, and to change nothing else. @pure */
export function changePrompt(
	target: string,
	board: ApprovedBoard,
	asked: { change: string; sheets: Buffer[] }
): string {
	const box = board.size.width + 'x' + board.size.height;
	return [
		'Change the approved artboard "' + board.title + '" (' + box + ') of ' + target + '.',
		'Change asked: ' + asked.change,
		'Change only what the change asks for. Keep every other element, text, colour token, style and position exactly as the approved artboard has it, and draw what you add with the tokens and components the artboard already uses.',
		'The first picture is the approved artboard as it renders' +
			(asked.sheets.length
				? '; the others are the component library sheets it was drawn with.'
				: '.'),
		'Return {"edits":[{"find","replace"}]}. Each "find" is one exact piece of the approved HTML below that occurs exactly once: quote enough of it to be unique. "replace" is what stands there instead; to add something, find the piece it goes beside and return that piece with the addition. Return as few and as small edits as the change needs: everything you do not edit stays as it is.',
		'The edited artboard stays one complete HTML document with <meta name="artboard-size" content="' +
			box +
			'">, every style in its one inline <style>, and pictures as inline SVG. Forbidden: script, link, frame, iframe, object, embed, form, meta refresh, on* handler attributes and any external URL.',
		'Approved artboard HTML:\nARTBOARD-START\n' + board.html + '\nARTBOARD-END'
	].join('\n\n');
}

/** The receipt as a person reads it. @pure */
export function formatChanged(receipt: ChangedDesign): string {
	const mock = receipt.mock ? 'MOCK: recorded answers replayed, no model called. ' : '';
	return [
		receipt.page + ' — changed for review (USD ' + receipt.costUsd.toFixed(2) + ')',
		mock + 'Change: ' + receipt.change,
		'Artboard | Texts kept | Changed regions | Style | Old and new',
		'--- | --- | --- | --- | ---',
		...receipt.results.map((r, i) =>
			[
				r.artboard,
				r.texts.kept + ' of ' + r.texts.total,
				r.regions.length,
				r.style.toFixed(2),
				receipt.diffs[i]
			].join(' | ')
		),
		'',
		'Layout | Model | Try | Result | USD | Minutes',
		'--- | --- | --- | --- | --- | ---',
		...receipt.attempts.map((a) =>
			[a.stage, a.model, a.try, a.outcome, a.costUsd.toFixed(3), a.minutes.toFixed(1)].join(' | ')
		),
		'',
		'Look at the old and new pictures, commit designs/' +
			receipt.canvas +
			', then ask for its review.'
	].join('\n');
}
