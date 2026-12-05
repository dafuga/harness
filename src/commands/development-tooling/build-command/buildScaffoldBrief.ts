// @harness-uid u_kw7hf3onif
import { scaffoldTier } from './buildPartScaffold';
import { briefReuse, reuseLine } from './buildReuse';
import type { BuildReuse } from './buildReuse.types';
import type { BuildPart } from './buildTask.types';

const atomRule =
	"Keep the scaffold's first two lines (@harness-tier and @harness-atoms) exactly as they are, and its shape: one script that reads typed props through $props(), then the markup, then one scoped <style> for your CSS. Write every native element as its atom call, as the scaffold does: the HTML tag with the hx- prefix (<hx-div>, <hx-span>, <hx-button>, <hx-a>, <hx-ul>, <hx-li>), an input by its type (<hx-input-checkbox>, <hx-input-text>), <svg> as <hx-svg> and an element inside it as <hx-svg-path>, <hx-svg-circle> or <hx-svg-rect>; attributes, classes, events and bindings stay the same. The build's shared tester refuses a part whose first two lines are gone or that writes a native tag without the prefix.";

const plainRule =
	"Keep the scaffold's shape: one script that reads typed props through $props(), then the markup, then one scoped <style> for your CSS.";

/** What a worker may read besides its contract: nothing, the scaffold, or the listed components. */
export const sourcesRule = (seeded: boolean, reuse: boolean): string =>
	`Build from this contract${seeded ? ', the design crop and the scaffold' : ' and the design crop'} only: do not open, copy or adapt other implementation files${reuse ? ', except to import a reusable component listed below' : ''}. Import the parts it composes by relative path and pass each the props listed for it above.`;

/** Pure: how a worker starts from the scaffold the build wrote into its two files. */
export function scaffoldBrief(part: BuildPart): string[] {
	if (!part.scaffold) return [];
	const template = part.kind === 'page' ? 'view' : 'component';
	return [
		`Start from the scaffold: ${part.target} already holds this project's ${part.kind === 'page' ? 'page' : 'component'} scaffold (the Harness ${template} template, tier ${scaffoldTier(part.kind)}) and ${part.test} a starting test. Edit both files, never start a new one: replace the scaffold's placeholder prop and markup with the design's, and the starting test's one assertion with yours. ${part.scaffold === 'atomic' ? atomRule : plainRule}`
	];
}

/**
 * Pure: the reusable components a part should import instead of rewriting. A brief already too
 * long for the task queue names only the committed list.
 */
export function reuseBrief(
	reuse: BuildReuse | undefined,
	part: BuildPart,
	filed: boolean
): string[] {
	if (!reuse?.units.length) return [];
	const rule =
		'where the design shows what one of them draws, import it and render it instead of drawing it again; never copy its markup.';
	if (filed)
		return [
			`Reusable components the project already has are listed in ${reuse.file}: read it before you draw a control, chip, card, table or dialog yourself; ${rule}`
		];
	const named = briefReuse(part.target, reuse.units).filter((unit) => unit.source !== part.target);
	return [
		`Reusable components: ${rule}\n${named.map((unit) => reuseLine(unit, part.target)).join('\n')}\nEvery other component this package can import: ${reuse.file}`
	];
}
