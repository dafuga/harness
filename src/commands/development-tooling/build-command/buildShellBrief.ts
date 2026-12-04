// @harness-uid u_kw7hf3onif
import type { PartInside, PartShell } from './buildLayoutRows.types';
import { slotPlace } from './buildLayoutRows';
import type { PartRows } from './buildPartRows.types';
import type { TaskBuild } from './buildTask.types';

const boardFacts = ({ board }: Pick<PartRows, 'board'>) =>
	board
		? [
				`Drawn on another artboard than the desktop one: judged at ${board.viewport.width}x${board.viewport.height}, against ${board.html}.`
			]
		: [];

const slotFacts = ({ shell }: Pick<PartRows, 'shell'>) =>
	shell
		? [
				`Content slot ${shell.name}: ${slotPlace(shell)}, ${shell.from === 'plan' ? 'given by the plan' : "derived from the plan's element tree"}.`
			]
		: [];

const shellLine = (shell: PartShell) =>
	`Shell: this layout is a shell around what a page shows. Take that content as the snippet prop \`children\` (\`children?: Snippet\`, with \`import type { Snippet } from 'svelte'\`) and render it with \`{@render children?.()}\` in the ${shell.name} slot: ${slotPlace(shell)}. Draw no page content yourself: whatever the design shows in that area is the page's, so leave it empty but for the children and take no prop for it. Leave \`children\` out of the example props: the shared tester passes a dashed placeholder of that size, fails this part unless it shows at that box, and judges only the layout's own region against its crop.`;

function insideLine(build: TaskBuild, { layout, slot }: PartInside) {
	const tag = build.parts.find((part) => part.name === layout)?.component ?? layout;
	return `Layout: this part is rendered inside the shared ${tag} layout. Import it and render everything else this part shows between its <${tag}> and </${tag}> tags: it shows there, in its ${slot} slot. Never draw the layout again.`;
}

/** Pure: the facts of a layout part: its slot and where that came from, and its own artboard. */
export const shellFacts = (rows: Pick<PartRows, 'shell' | 'board'>) => [
	...slotFacts(rows),
	...boardFacts(rows)
];

/** Pure: what a shell is told of its slot, and what a part rendered inside a shell is told. */
export const shellBrief = (build: TaskBuild, rows: PartRows): string[] => [
	...(rows.shell ? [shellLine(rows.shell)] : []),
	...(rows.inside ?? []).map((inside) => insideLine(build, inside))
];

/** A layout's slot as a contract input, so the task's contract hash covers it. */
export const shellInput = (shell: PartShell) => ({
	name: `slot ${shell.name}`,
	type: 'Snippet',
	required: false,
	description: `What a page shows in this layout, passed as \`children\` and rendered at ${slotPlace(shell)}.`
});
