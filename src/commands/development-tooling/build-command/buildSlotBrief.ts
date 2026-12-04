// @harness-uid u_kw7hf3onif
import type { ContractRow, DesignBox, PartPass, PartRows, PartSlot } from './buildPartRows.types';
import type { TaskBuild } from './buildTask.types';

const label = (row: ContractRow) =>
	`${row.kind === 'text' ? 'text' : row.role} "${row.value}" (${row.id})`;

/** The place in words a worker can find: the rows the design draws just above and just below. */
function place(rows: ContractRow[], box: DesignBox) {
	const above = rows.filter((row) => row.box.y + row.box.height <= box.y).at(-1);
	const below = rows.find((row) => row.box.y >= box.y + box.height);
	const said = [above && `below ${label(above)}`, below && `above ${label(below)}`];
	return said.filter(Boolean).join(' and ') || 'between the pieces of its crop';
}

const slotLine = (rows: ContractRow[], slot: PartSlot) =>
	`Slot: the design draws ${slot.part} inside this part, ${place(rows, slot.box)}, but this part does not build it. Take it as an optional snippet prop \`${slot.prop}\` (\`${slot.prop}?: Snippet\`, with \`import type { Snippet } from 'svelte'\`) and render it at that place with \`{@render ${slot.prop}?.()}\`, inside the same frame as the rest. The part that composes this one passes it in. Leave it out of the example props: the shared tester passes a snippet of its own and fails this part unless it shows at that place.`;

function passLine(build: TaskBuild, pass: PartPass) {
	const component = (name: string) =>
		build.parts.find((part) => part.name === name)?.component ?? name;
	const [into, part] = [component(pass.into), component(pass.part)];
	if (pass.frame) return framePassLine(into);
	return `Slots: ${into} takes ${part} through its snippet prop \`${pass.prop}\`. The design draws ${pass.part} inside ${pass.into}: render it as {#snippet ${pass.prop}()}<${part} ... />{/snippet} between the <${into}> tags, not before or after it.`;
}

const frameLine = (slot: PartSlot) =>
	`Frame: this part is the frame around ${slot.part}. Its crop shows one of them whole, but draw only the frame itself (surface, border, radius, padding). Take the content as the snippet prop \`children\` (\`children?: Snippet\`, with \`import type { Snippet } from 'svelte'\`) and render it inside the frame with \`{@render children?.()}\`. Also take optional \`tone\` (\`'default' | 'error' | 'warning'\`, using \`--hx-color-border\`, \`--hx-color-error-line\`, \`--hx-color-warning-line\`; default to \`'default'\` and set \`example\` to whichever tone this crop draws) and optional \`flush\` (\`flush?: boolean\`; when true, padding is 0) so callers whose border colour or padding differs from this crop can compose the frame directly. Give the frame \`height: 100%\` so cards in equal-height grid rows stretch to match their siblings. Draw none of the text or controls the crop shows and take no prop for them. The shared tester passes a snippet of its own and fails this part unless that shows inside the frame, with no other text.`;

const framePassLine = (frame: string) =>
	`Frame: ${frame} is this part's frame and draws only the surface. Render everything this part shows between the <${frame}> and </${frame}> tags, not before or after it; render <${frame}> as this part's root (or give any outer wrapper \`height: 100%\`) so the frame stretches in equal-height grid rows, and pass its \`tone\` or \`flush\` props when this part's border colour or padding differs from its default.`;

/**
 * Pure: what a part is told about a part the design draws inside another that does not compose
 * it, and about a frame: the frame itself, and each part built on it.
 */
export function slotBrief(build: TaskBuild, rows: PartRows): string[] {
	return [
		...(rows.slots ?? []).map((slot) => (slot.frame ? frameLine(slot) : slotLine(rows.rows, slot))),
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
