// @harness-uid u_kw7hf3onif
import { extendIntro, extendRules } from './buildExtendBrief';
import type { BuildPart, PublishedPlan } from './buildTask.types';

/**
 * Pure: the first lines of an edit task: which file, and that the rest of it stays. A shared
 * layout part extended for one more page is told so: its design did not change, a page was added.
 */
export const editIntro = (plan: PublishedPlan, part: BuildPart) =>
	part.extended
		? extendIntro(plan, part)
		: `Edit the existing ${part.kind} ${part.component} ("${part.name}") for the changed ${plan.name} design.\nEdit this file in place: ${part.target}. Keep everything the new design does not change.`;

const sharedRule = (part: BuildPart) =>
	`This is a shared component and other parts use it as it is. Only this compatible change is allowed: ${part.compatible ?? 'an additive one'} Keep every existing prop with its name, type and default; a new prop must be optional and default to today's behaviour. After your turn the build runs the tests of every user; one that fails stops the build, and no user is edited to fit.`;

/** Pure: what a new variant is told about the shared unit it stands beside. */
export const variantRules = (part: BuildPart) =>
	part.variantOf
		? [
				`This is a new variant beside the shared unit ${part.variantOf}, which other parts use as it is. Leave that unit and its tests as they are.${part.reason ? ` Why a variant: ${part.reason}` : ''}`
			]
		: [];

/** Pure: how an edit differs from a build from scratch: start from the file, leave tests alone. */
export function editRules(plan: PublishedPlan, part: BuildPart): string[] {
	if (part.extended) return extendRules(part);
	const frozen = [...(part.tests?.existing ?? []), ...(part.tests?.users ?? [])];
	return [
		...(part.reason ? [`What changes: ${part.reason}`] : []),
		...(part.previousImage
			? [
					`Old design crop: ${plan.folder}/${part.previousImage}\nThe design crop above is the new one.`
				]
			: []),
		'Start from the file as it is: read it first and change only what the new crop and the contract rows ask for. Keep its other props, markup, imports and behaviour. Import the parts it composes by relative path and pass each the props listed for it above.',
		...(part.kind === 'component' ? [sharedRule(part)] : []),
		frozen.length
			? `Existing tests are read-only. They must pass unchanged after your edit, and the task refuses a change to any of them:\n${frozen.map((file) => `- ${file}`).join('\n')}`
			: 'Existing tests are read-only: the task refuses a change to any test file that is already there.',
		`Put the assertions for what is new in the new file ${part.test}; never in an existing test.`
	];
}
