// @harness-uid u_kw7hf3onif
import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { ExpectedCliError } from '../../../core/errors';
import {
	proposeDesignPlan,
	stageSession,
	dataStage,
	mainStage,
	sharedStage,
	type ProposalInput
} from './designPlanProposal';
import { elementText } from './designCropCandidates';
import type { Elements } from './designCropCandidates.types';
import type { DesignPicture } from './designPlanPictures';
import { settleSharedParts } from './settleSharedParts';
import type { SharedPart } from './settleSharedParts.types';
export type BoardDesign = { picture: DesignPicture; elements: Elements };
const guidance =
	'Use plain names. The inventory describes the rendered approved design. Ignore the app shell around the page: the sidebar, workspace name, global navigation and account links. Ignore hidden dialogs and other screens. Do not speculate about implementation.';
const sharedPrompt =
	'Step 3. Enumerate the shared components within these sections: the reusable building blocks a design system would hold, not page layout. Walk each section from top to bottom and list each kind once. Check for each of these and list the ones that are visible: a dialog surface, when the first inventory row is a dialog, meaning the whole dialog cut from that row; a card frame, meaning the bordered or filled box around content, listed on its own as well as any specific card built from it; a section heading; each list, including a settings list of label and control rows, and separately its repeated row; a label and value pair; chips, tags and status badges; a progress bar or a meter, described as its track and fill alone, since a count or caption beside it is separate text; text inputs; toggles; tables; and each distinct button, such as an add button or an icon-only action. Leave out layout wrappers, rows inside a card, plain text lines and decorative icons. Give every component a name that differs from each section name and from the other components. Describe what each part is and visibly shows; do not guess its layout direction or amounts. Then compare the design library. Use reuse or adapt with the exact library name only when that sheet is this same component, not merely a sheet that contains it; otherwise new and an empty library. For usedBy use exact names of sections or component rows.';
function distinct(names: string[]) {
	const seen = new Set<string>();
	const twice = names.filter((n) => seen.size === seen.add(n.toLowerCase()).size);
	if (twice.length)
		throw new ExpectedCliError(
			'Give distinct names for distinct parts. Rename: ' + [...new Set(twice)].join(', ')
		);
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

async function sharedComponents(
	session: ReturnType<typeof stageSession>,
	inventory: string,
	owners: string[],
	library: BoardDesign[]
) {
	const lib = library.map((b) => ({ name: b.picture.name, inventory: elementText(b.elements) }));
	const settle = (parts: SharedPart[]) =>
		settleSharedParts(
			parts,
			owners,
			lib.map((l) => l.name)
		);
	let required: string[] = [];
	const proposed = await proposeDesignPlan(
		session,
		{
			stage: 'shared',
			schema: sharedStage,
			images: [],
			prompt: [sharedPrompt, guidance, inventory, 'Page sections ' + JSON.stringify(owners)]
				.concat('Design library ' + JSON.stringify(lib))
				.join('\n')
		},
		(r) => {
			// Names, owners and library fields are settled by code; only what code cannot decide goes back to a model.
			const parts = settle(r.components).components.map((x) => x.name);
			distinct([...owners, ...parts]);
			if (required.some((n) => !parts.includes(n)))
				throw new ExpectedCliError(
					'Metadata repair must retain every previously proposed component name: ' +
						required.join(', ')
				);
			required = parts;
		}
	);
	const settled = settle(proposed.components);
	await writeFile(
		join(session.run, 'shared-settled.json'),
		JSON.stringify(settled, null, 2) + '\n'
	);
	return { components: settled.components };
}
