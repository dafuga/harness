// @harness-uid u_kw7hf3onif
import type { FrameCut, FrameSize } from './partFrameGap.types';

/** A side this much larger or smaller here is no gap: the plan and the tester round a box apart. */
const rounding = 1;

/** What a report is told of the pictures, for each way the design picture was cut. */
const cutWords: Record<FrameCut, string> = {
	plan: "Both pictures are cut at the plan's box, not at the frame as drawn here.",
	here: 'The design picture is cut at the frame as drawn here.',
	open: "The design picture is brought to the plan's size around its open place."
};

const sized = ({ width, height }: FrameSize) => `${width}x${height} px`;
const grown = (by: number, more: string, less: string) =>
	by ? [`${Math.abs(by)} px ${by > 0 ? more : less}`] : [];

/**
 * Pure: what a failed picture is told when this computer draws the part's frame, its own box in
 * the design, at another size than the plan has it: both sizes, how far they are apart and how
 * the pictures were cut. Another computer's fonts make text rows taller or wider, and a frame
 * that grows with them no longer fills the plan's box: the picture rows then fail on borders,
 * corners and content without a word of the size. The size here is this computer's alone, and
 * a writer given it once made a page pass by copying it: the note says to keep the plan's size.
 * It stays within one line of a report. Nothing when the frame was not measured here, or has
 * the plan's size to within a pixel of rounding.
 */
export function frameGapNote(plan: FrameSize, here: FrameSize | undefined, cut: FrameCut) {
	if (!here) return undefined;
	const [taller, wider] = [here.height - plan.height, here.width - plan.width];
	if (Math.abs(taller) <= rounding && Math.abs(wider) <= rounding) return undefined;
	const gap = [...grown(taller, 'taller', 'shorter'), ...grown(wider, 'wider', 'narrower')];
	const keep = `Keep the built part at the plan's size, ${sized(plan)}: do not copy this computer's size into it.`;
	return `on this computer the design draws this part's frame ${sized(here)}; the plan has it ${sized(plan)}: ${gap.join(' and ')} here. ${keep} ${cutWords[cut]}`;
}

/** Pure: the note a picture fail adds when the frame has another size here; none otherwise. */
export const frameGapNotes = (failed: number, gap?: string) => (failed && gap ? [gap] : []);
