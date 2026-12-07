// @harness-uid u_kw7hf3onif
import type { SheetFlag } from './buildSheet.types';

const fields = (value: unknown): Record<string, unknown> =>
	value && typeof value === 'object' ? (value as Record<string, unknown>) : {};
const number = (value: unknown) =>
	typeof value === 'number' && Number.isFinite(value) ? value : 0;

/**
 * Pure: the flagged sections of a tester verdict, each as a box in the pixels of the built
 * picture the verdict names. A verdict from before the section-level look has none.
 */
export function sheetFlags(report: unknown): SheetFlag[] {
	const sections = fields(fields(report).sections);
	const at = fields(sections.at);
	const scores = Array.isArray(sections.scores) ? sections.scores.map(fields) : [];
	return scores
		.filter((score) => score.flagged === true)
		.map((score) => {
			const box = fields(score.box);
			return {
				name: String(score.name ?? ''),
				score: number(score.score),
				x: number(at.x) + number(box.x),
				y: number(at.y) + number(box.y),
				width: number(box.width),
				height: number(box.height)
			};
		});
}

/** Pure: the outlines drawn over the built picture, at the scale the picture is shown in. */
export function flagOutlines(flags: SheetFlag[], scale: number): string {
	const size = (length: number) => Math.round(length * scale);
	return flags
		.map(
			(flag) =>
				`<i class="flag" style="left:${size(flag.x)}px;top:${size(flag.y)}px;width:${size(flag.width)}px;height:${size(flag.height)}px"></i>`
		)
		.join('');
}

/** Pure: the flagged sections in words: each name with the share of it that clearly differs. */
export function flagWords(flags: SheetFlag[]): string {
	const said = flags.map((flag) => `${flag.name} ${Math.round(flag.score * 100)}%`);
	return said.length ? `Sections that look different: ${said.join(', ')}` : '';
}
