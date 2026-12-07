// @harness-uid u_kw7hf3onif
import type { DesignBox } from '../buildPartRows.types';
import type { PartPicture, Picture } from './partPicture.types';
import type {
	HeldPicture as Held,
	PartSection,
	SectionScore,
	SectionsMeasure,
	SmoothedPicture as Smoothed
} from './partSections.types';
import { lab } from './pictureColour';

/** Smoothed colours further apart than this (CIE76) look clearly different, not just smoothed. */
export const clearGap = 8;

/** A section with this share of clearly different places, or more, is flagged. */
export const flagShare = 0.1;

/** How far, in pixels, a section may sit from its design place before the offset itself counts. */
export const sectionReach = 2;

/** Every how many pixels a section is sampled, each way. */
const step = 2;

/** How far, in pixels, each pixel is smoothed each way: the mean of the 7x7 pixels around it. */
const smoothReach = 3;

/** Pure: the picture smoothed, so text smoothing and hairline jitter fade and shapes stay. */
function smoothed({ width, height, data }: Picture): Smoothed {
	const [r, n] = [smoothReach, (2 * smoothReach + 1) ** 2];
	const out = new Float32Array(width * height * 3);
	for (let y = 0; y < height; y++)
		for (let x = 0; x < width; x++) {
			const sum = [0, 0, 0];
			for (let dy = -r; dy <= r; dy++)
				for (let dx = -r; dx <= r; dx++) {
					const px = Math.min(width - 1, Math.max(0, x + dx));
					const py = Math.min(height - 1, Math.max(0, y + dy));
					const at = (py * width + px) * 4;
					sum[0] += data[at];
					sum[1] += data[at + 1];
					sum[2] += data[at + 2];
				}
			out.set(lab([sum[0] / n, sum[1] / n, sum[2] / n]), (y * width + x) * 3);
		}
	return { width, height, lab: out };
}

/** The index of the place nearest x, y that lies inside the picture. */
const placeAt = ({ width, height }: Smoothed, x: number, y: number) =>
	(Math.min(height - 1, Math.max(0, y)) * width + Math.min(width - 1, Math.max(0, x))) * 3;

const holds = (box: DesignBox, x: number, y: number) =>
	x >= box.x && x < box.x + box.width && y >= box.y && y < box.y + box.height;

/** The share of a section's places that clearly differ with the built picture moved by a shift. */
function shareAt(design: Held, built: Held, section: PartSection, shift: [number, number]) {
	const { box, without = [] } = section;
	let [places, clear] = [0, 0];
	for (let y = box.y; y < box.y + box.height; y += step)
		for (let x = box.x; x < box.x + box.width; x += step) {
			if (without.some((other) => holds(other, x, y))) continue;
			const one = placeAt(design.picture, design.at.x + x, design.at.y + y);
			const other = placeAt(built.picture, built.at.x + x + shift[0], built.at.y + y + shift[1]);
			const [wanted, seen] = [design.picture.lab, built.picture.lab];
			const far = Math.hypot(
				wanted[one] - seen[other],
				wanted[one + 1] - seen[other + 1],
				wanted[one + 2] - seen[other + 2]
			);
			places++;
			if (far > clearGap) clear++;
		}
	return places ? clear / places : 0;
}

/** The least share over every shift within reach: a section two pixels off still looks alike. */
function sectionShare(design: Held, built: Held, section: PartSection): number {
	let least = 1;
	for (let dy = -sectionReach; dy <= sectionReach && least > 0; dy++)
		for (let dx = -sectionReach; dx <= sectionReach && least > 0; dx++)
			least = Math.min(least, shareAt(design, built, section, [dx, dy]));
	return least;
}

/**
 * Pure: how each section of the built picture looks against the same section of the design.
 * Both pictures are smoothed first and every section may sit two pixels off, so text smoothing
 * and small offsets never count; a section is flagged only when a clear share of it differs.
 */
export function sectionsMeasure(
	design: PartPicture,
	built: PartPicture,
	{ source, sections }: { source: SectionsMeasure['source']; sections: PartSection[] }
): SectionsMeasure {
	const wanted = { picture: smoothed(design), at: design.box };
	const seen = { picture: smoothed(built), at: built.box };
	const scores: SectionScore[] = sections.map((section) => {
		const score = Math.round(sectionShare(wanted, seen, section) * 1000) / 1000;
		return { name: section.name, box: section.box, score, flagged: score >= flagShare };
	});
	const flagged = scores.filter((score) => score.flagged).map((score) => score.name);
	return { source, at: { x: built.box.x, y: built.box.y }, flagged, scores };
}
