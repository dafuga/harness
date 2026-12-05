// @harness-uid u_kw7hf3onif
import type { ContractRow, DesignBox, PartPass, PartRows, PartSlot } from './buildPartRows.types';
import type { TaskBuild } from './buildTask.types';

const label = (row: ContractRow) =>
	`${row.kind === 'text' ? 'text' : row.role} "${row.value}" (${row.id})`;

/** What a part draws that a slot is placed against, top down: its rows and its other slots. */
function marks({ rows, slots }: PartRows, slot: PartSlot) {
	const others = (slots ?? []).filter((other) => other !== slot && !other.frame);
	const drawn = [
		...rows.map((row) => ({ box: row.box, said: label(row) })),
		...others.map((other) => ({ box: other.box, said: `the ${other.part} slot` }))
	];
	return drawn.sort((a, b) => a.box.y - b.box.y);
}

const bottom = (box: DesignBox) => box.y + box.height;

/** What the design draws just above and just below a slot, among the part's rows and slots. */
function neighbours(part: PartRows, slot: PartSlot) {
	const drawn = marks(part, slot);
	const above = drawn
		.filter((mark) => bottom(mark.box) <= slot.box.y)
		.reduce<
			(typeof drawn)[number] | undefined
		>((lowest, mark) => (!lowest || bottom(mark.box) > bottom(lowest.box) ? mark : lowest), undefined);
	const below = drawn.find((mark) => mark.box.y >= bottom(slot.box));
	return { above, below };
}

/** The place in words a worker can find: what the design draws just above and just below. */
function place({ above, below }: ReturnType<typeof neighbours>) {
	const said = [above && `below ${above.said}`, below && `above ${below.said}`];
	return said.filter(Boolean).join(' and ') || 'between the pieces of its crop';
}

/** The distances the picture is judged on: the box filled into the slot, its place and gaps. */
function sizes(part: PartRows, slot: PartSlot, { above, below }: ReturnType<typeof neighbours>) {
	const { box } = part;
	if (!box) return '';
	const { x, y, width, height } = slot.box;
	const gaps = [
		above && `${y - bottom(above.box)} px under ${above.said}`,
		below && `${below.box.y - bottom(slot.box)} px over ${below.said}`
	].filter(Boolean);
	const apart = gaps.length ? `: ${gaps.join(' and ')}` : '';
	return ` The shared tester fills it with a ${width}x${height} px box, which the design draws at x ${x - box.x}, y ${y - box.y} of this part's ${box.width}x${box.height} px box${apart}. Keep these distances to the pixel, with the --hx-* spacing token of that value, and add no height around the slot.`;
}

function slotLine(part: PartRows, slot: PartSlot) {
	const near = neighbours(part, slot);
	return `Slot: the design draws ${slot.part} inside this part, ${place(near)}, but this part does not build it. Take it as an optional snippet prop \`${slot.prop}\` (\`${slot.prop}?: Snippet\`, with \`import type { Snippet } from 'svelte'\`) and render it at that place with \`{@render ${slot.prop}?.()}\`, inside the same frame as the rest. The part that composes this one passes it in. Leave it out of the example props: the shared tester passes a snippet of its own and fails this part unless it shows at that place.${sizes(part, slot, near)}`;
}

function passLine(build: TaskBuild, pass: PartPass) {
	const component = (name: string) =>
		build.parts.find((part) => part.name === name)?.component ?? name;
	const [into, part] = [component(pass.into), component(pass.part)];
	if (pass.frame) return framePassLine(into);
	return `Slots: ${into} takes ${part} through its snippet prop \`${pass.prop}\`. The design draws ${pass.part} inside ${pass.into}: render it as {#snippet ${pass.prop}()}<${part} ... />{/snippet} between the <${into}> tags, not before or after it.`;
}

const frameLine = (slot: PartSlot) =>
	`Frame: this part is the frame around ${slot.part}. Its crop shows one of them whole, but draw only the frame itself (surface, border, radius, padding). Take the content as the snippet prop \`children\` (\`children?: Snippet\`, with \`import type { Snippet } from 'svelte'\`) and render it inside the frame with \`{@render children?.()}\`. Draw none of the text or controls the crop shows and take no prop for them. The shared tester passes a snippet of its own and fails this part unless that shows inside the frame, with no other text.`;

const framePassLine = (frame: string) =>
	`Frame: ${frame} is this part's frame and draws only the surface. Render everything this part shows between the <${frame}> and </${frame}> tags, not before or after it.`;

/**
 * Pure: what a part is told about a part the design draws inside another that does not compose
 * it, and about a frame: the frame itself, and each part built on it.
 */
export function slotBrief(build: TaskBuild, rows: PartRows): string[] {
	return [
		...(rows.slots ?? []).map((slot) => (slot.frame ? frameLine(slot) : slotLine(rows, slot))),
		...(rows.passes ?? []).map((pass) => passLine(build, pass))
	];
}

/** One slot as a contract input, so the task's contract hash covers it. */
export const slotInput = (slot: PartSlot) => ({
	name: `slot ${slot.prop}`,
	type: 'Snippet',
	required: false,
	description: slot.frame
		? `What ${slot.part} show: each renders it between this frame's tags.`
		: `${slot.part}, passed in by the part that composes this one and rendered where the design draws it.`
});
