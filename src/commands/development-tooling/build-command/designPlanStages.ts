// @harness-uid u_kw7hf3onif
import type { Page } from '@playwright/test';
import type { z } from 'zod';
import { ExpectedCliError } from '../../../core/errors';
import {
	proposeDesignPlan,
	stageSession,
	dataStage,
	mainStage,
	sharedStage,
	type ProposalInput
} from './designPlanProposal';
import { assertBox, designCrop, modelPictures, type DesignPicture } from './designPlanPictures';
type Session = ReturnType<typeof stageSession>;
type Main = z.infer<typeof mainStage>;
type Data = z.infer<typeof dataStage>;
type Inputs = Awaited<ReturnType<typeof modelPictures>>;
const guidance =
	'Use plain names from the design. Describe only what the pictures support. Exclude global navigation, hidden dialogs and other screens. The implementation will be considered separately.';
const rectangle =
	'Give a tight rectangle around the complete visible part, using left, top, right and bottom from 0 to 1000 within its indicated image.';
function unique(names: string[]) {
	if (new Set(names.map((s) => s.trim().toLowerCase())).size !== names.length)
		throw new ExpectedCliError('Use distinct, plain names for distinct design parts.');
}
function nonvisual(session: Session, images: Inputs) {
	return proposeDesignPlan(
		session,
		{
			stage: 'data',
			schema: dataStage,
			images: images.map((p) => p.bytes),
			prompt: [
				'Step 1. What data and behavior does the design of ' + session.input.name + ' imply?',
				guidance,
				'Describe each need, why it is visible or necessary, and which visible part needs it. Stay at the product level. The pictures show the page in its approved sizes.'
			].join('\n')
		},
		(r) => unique(r.data.map((x) => x.name))
	);
}
function mainSections(session: Session, images: Inputs, data: Data) {
	return proposeDesignPlan(
		session,
		{
			stage: 'main',
			schema: mainStage,
			images: images.map((p) => p.bytes),
			prompt: [
				'Step 2. Identify the main page-specific sections of ' + session.input.name + '.',
				guidance,
				rectangle,
				'The first picture is the primary artboard. Measure all boxes in it. List each main content group and each distinct sidebar section. Group repeated instances into their containing section. Do not enumerate individual list entries or cards, copies of one control, or controls belonging inside another section. Each row is one contiguous page-specific section. The script adds the whole page.',
				'Previously inferred data and behavior: ' + JSON.stringify(data.data)
			].join('\n')
		},
		(r) => {
			unique([session.input.name, ...r.sections.map((s) => s.name)]);
			r.sections.forEach((s) => assertBox(s.box));
		}
	);
}
function sharedComponents(
	session: Session,
	context: { data: Data; main: Main; owners: string[]; library: string[] },
	images: Inputs
) {
	const { data, main, owners, library } = context;
	return proposeDesignPlan(
		session,
		{
			stage: 'shared',
			schema: sharedStage,
			images: images.map((p) => p.bytes),
			prompt: [
				'Step 3. Identify shared components visible inside the page sections of ' +
					session.input.name +
					'.',
				guidance,
				rectangle,
				'First compare the supplied component-library designs by name AND picture. Use the exact library name for a visual and behavioral match, or leave library empty. Set decision to reuse for the same design, adapt for a changed library design (describe the change), or new for a distinct component with empty library. Shared component names must be distinct from the main section names.',
				'Images in order: page and section crops ' +
					JSON.stringify(owners) +
					' followed by the component-library pictures ' +
					JSON.stringify(library) +
					'.',
				'For each component use one representative section crop. Set cropOf to that section name and measure the box relative to its crop. List visible owners in usedBy. Inspect the full primary picture as well as the section crops. Inventory distinct repeated and standalone controls, including small icon-only navigation or action affordances, labels, badges, progress indicators, rows and frames when visible.',
				'Design-implied behavior: ' + JSON.stringify(data.data),
				'Page sections: ' +
					JSON.stringify(main.sections.map((s) => ({ name: s.name, description: s.description })))
			].join('\n')
		},
		(r) => {
			unique([...owners, ...r.components.map((p) => p.name)]);
			const names = new Set([...owners, ...r.components.map((c) => c.name)]);
			for (const p of r.components) {
				assertBox(p.box);
				if (
					!owners.includes(p.cropOf) ||
					(p.library && !library.includes(p.library)) ||
					(p.decision === 'new') !== !p.library ||
					p.usedBy.some((n) => !names.has(n) || n === p.name)
				)
					throw new ExpectedCliError(
						'Choose the pictured owner, exact library name and valid component users for ' + p.name
					);
			}
		}
	);
}
export async function runDesignStages(
	input: ProposalInput,
	page: Page,
	run: string,
	designs: { boards: DesignPicture[]; library: DesignPicture[] }
) {
	const session = stageSession(input, run);
	const art = await modelPictures(page, designs.boards, run, 'model-page');
	const data = await nonvisual(session, art);
	const main = await mainSections(session, art, data);
	const root = { ...designs.boards[0], name: input.name };
	const crops = [root];
	for (const [i, p] of main.sections.entries())
		crops.push(await designCrop(page, root, { ...p, file: 'main-' + i + '.png' }, run));
	const owners = crops.map((p) => p.name),
		library = designs.library.map((p) => p.name);
	const sharedImages = await modelPictures(
		page,
		[...crops, ...designs.library],
		run,
		'model-shared'
	);
	const shared = await sharedComponents(session, { data, main, owners, library }, sharedImages);
	for (const [i, p] of shared.components.entries()) {
		const parent = crops[owners.indexOf(p.cropOf)];
		crops.push(await designCrop(page, parent, { ...p, file: 'shared-' + i + '.png' }, run));
	}
	return { data, main, shared, crops, steps: session.attempts };
}
