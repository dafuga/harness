// @harness-uid u_kw7hf3onif
import { ExpectedCliError } from '../../../core/errors';
import {
	proposeDesignPlan,
	stageSession,
	dataStage,
	mainStage,
	sharedStage,
	type ProposalInput
} from './designPlanProposal';
import { elementText, type Elements } from './designCropCandidates';
import type { DesignPicture } from './designPlanPictures';
export type BoardDesign = { picture: DesignPicture; elements: Elements };
const guidance =
	'Use plain names. The inventory describes the rendered approved design. Ignore global navigation, hidden dialogs and other screens. Do not speculate about implementation.';
function distinct(names: string[]) {
	if (new Set(names.map((x) => x.toLowerCase())).size !== names.length)
		throw new ExpectedCliError('Give distinct names for distinct parts.');
}
export async function runDesignStages(
	input: ProposalInput,
	run: string,
	boards: BoardDesign[],
	library: BoardDesign[]
) {
	const session = stageSession(input, run),
		name = input.name;
	const primary = elementText(boards[0].elements);
	const inventory =
		'Approved primary design for ' +
		name +
		'\n' +
		primary +
		'\nAlternate approved designs (include only parts visible on the primary): ' +
		JSON.stringify(
			boards.slice(1).map((b) => ({ name: b.picture.name, elements: elementText(b.elements) }))
		);
	const data = await proposeDesignPlan(
		session,
		{
			stage: 'data',
			schema: dataStage,
			images: [],
			prompt: [
				'Step 1. Infer the data and behavior required by this page. State each need and the visible part that uses it.',
				guidance,
				inventory
			].join('\n')
		},
		(r) => distinct(r.data.map((x) => x.name))
	);
	const main = await proposeDesignPlan(
		session,
		{
			stage: 'main',
			schema: mainStage,
			images: [],
			prompt: [
				'Step 2. Identify the main page-specific sections, including distinct sidebar sections. One section per contiguous group. Group repeated instances. Exclude the root and shared controls.',
				guidance,
				inventory,
				JSON.stringify(data.data)
			].join('\n')
		},
		(r) => distinct([name, ...r.sections.map((x) => x.name)])
	);
	const owners = [name, ...main.sections.map((x) => x.name)];
	const shared = await sharedComponents(session, inventory, owners, library);
	return { data, main, shared, steps: session.attempts, crops: [] as DesignPicture[] };
}

function sharedComponents(
	session: ReturnType<typeof stageSession>,
	inventory: string,
	owners: string[],
	library: BoardDesign[]
) {
	const lib = library.map((b) => ({ name: b.picture.name, inventory: elementText(b.elements) }));
	const names = lib.map((l) => l.name);
	let required: string[] = [];
	return proposeDesignPlan(
		session,
		{
			stage: 'shared',
			schema: sharedStage,
			images: [],
			prompt: [
				'Step 3. Enumerate the shared components within these sections. Walk each section from top to bottom and name every reusable kind of part once, however small: the card or panel frame that boxes content, separately from what it holds; each list, and separately its repeated row; label and value pairs; section headings; chips, tags and status badges; meters; text inputs; toggles; tables; and each distinct button, including add buttons and icon-only actions. List a part even when the library already draws it. Start by comparing the design library. Use reuse or adapt with the exact matching library name, otherwise new and an empty library. For usedBy use exact names of sections or component rows.',
				guidance,
				inventory,
				'Page sections ' + JSON.stringify(owners),
				'Design library ' + JSON.stringify(lib)
			].join('\n')
		},
		(r) => {
			const parts = r.components.map((x) => x.name);
			distinct([...owners, ...parts]);
			if (required.some((n) => !parts.includes(n)))
				throw new ExpectedCliError(
					'Metadata repair must retain every previously proposed component name: ' +
						required.join(', ')
				);
			required = parts;
			for (const p of r.components) {
				if (
					(p.library && !names.includes(p.library)) ||
					(p.decision === 'new') !== !p.library ||
					p.usedBy.some((n) => n === p.name || ![...owners, ...parts].includes(n))
				)
					throw new ExpectedCliError(
						'Repair owner and library fields for ' + p.name + '; preserve the inventory.'
					);
			}
		}
	);
}
