import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { createTempDirectory } from '../../support/temporary';
import type { ChangeVerdict } from '../../../src/commands/development-tooling/build-command/buildChange.types';
import type {
	PlanPart,
	PublishedPlan,
	TaskBuildPorts
} from '../../../src/commands/development-tooling/build-command/buildTask.types';
import type { LiveReceipt } from '../../../src/commands/development-tooling/build-command/liveReceipt.types';
import { newTaskBuild } from '../../../src/commands/development-tooling/build-command/buildTaskStages';
import { buildPlanFixture, fakePorts, receiptFixture } from './buildTaskFixture';

const hub = 'packages/hub/';
const shared = `${hub}src/components/shared-primitives/`;
const feature = `${hub}src/components/planning-collaboration/`;
const sharedTests = `${hub}test/components/shared-primitives/`;
const featureTests = `${hub}test/components/planning-collaboration/`;

export const changeTarget = `${hub}src/routes/lists/+page.svelte`;
export const pageTest = `${hub}test/routes/hub-lists-page.test.ts`;
export const pillTest = `${sharedTests}pill.test.ts`;
export const pillUserTests = [
	`${sharedTests}list-row.test.ts`,
	`${sharedTests}agents-card.test.ts`
];

/**
 * A change plan as `harness plan page` publishes it for "Add a 'Due this week' chip": every row
 * that names an existing unit carries its source, and a shared adapt lists every user.
 */
function changedMain([page, header, table]: PlanPart[]): PlanPart[] {
	return [
		{
			...page,
			decision: 'adapt',
			unit: 'hub.page.lists',
			source: changeTarget,
			tests: [pageTest],
			reason: 'The chip row is new.',
			previousImage: 'previous/artboard-0.png'
		},
		{
			...header,
			decision: 'adapt',
			unit: 'hub.component.hub-lists-header',
			source: `${feature}HubListsHeader.svelte`,
			tests: [`${featureTests}hub-lists-header.test.ts`],
			reason: 'The toolbar gains the chip.'
		},
		{
			...table,
			decision: 'keep',
			unit: 'hub.component.hub-lists-lists-table',
			source: `${feature}HubListsListsTable.svelte`,
			tests: [`${featureTests}hub-lists-lists-table.test.ts`],
			reason: 'No changed region.'
		}
	];
}

function changedShared(): PlanPart[] {
	return [
		{
			name: 'List row',
			description: 'One list',
			usedBy: ['Lists table'],
			decision: 'keep',
			unit: 'hub.component.list-row',
			source: `${shared}ListRow.svelte`,
			tests: [pillUserTests[0]],
			reason: 'No changed region.'
		},
		{
			name: 'Pill',
			description: 'Status chip',
			usedBy: ['List row', 'Header'],
			image: 'shared-1.png',
			decision: 'adapt',
			unit: 'hub.component.pill',
			source: `${shared}Pill.svelte`,
			tests: [pillTest],
			reason: 'The chip shows a count.',
			compatible: 'A new optional count prop; without it the chip renders as today.',
			users: [
				{ unit: 'hub.component.list-row', tests: [pillUserTests[0]] },
				{ unit: 'hub.component.agents-card', tests: [pillUserTests[1]] }
			]
		},
		{
			name: 'Due chip',
			description: 'The Due this week filter chip',
			usedBy: ['Header'],
			decision: 'new'
		}
	];
}

export function changePlanFixture(): PublishedPlan {
	const plan = buildPlanFixture();
	return { ...plan, main: changedMain(plan.main), shared: changedShared() };
}

const sides = { inputs: [], outputs: [], errors: [] };

/** One row of a saved change plan, in the words of `harness plan page`: nulls where no unit fits. */
const savedRow = (group: string) => (part: PlanPart) => ({
	part: part.name,
	group,
	action: part.decision,
	unit: part.unit ?? null,
	source: part.source ?? null,
	contract: null,
	tests: part.tests ?? [],
	image: part.image ?? null,
	changed: part.decision !== 'keep',
	shared: group === 'shared',
	reason: part.reason ?? '',
	...(part.users
		? {
				users: part.users,
				compatibility: {
					form: 'optional-prop',
					statement: part.compatible,
					edits: [],
					before: sides,
					after: sides
				}
			}
		: {})
});

/**
 * The same change plan as `harness plan page` saves it: plain parts, a library decision on the
 * shared ones, and every decision in one `change` block of rows. `rows` replace rows by part.
 */
export function savedChangePlanFixture(
	rows: (Record<string, unknown> & { part: string })[] = []
): PublishedPlan {
	const plan = changePlanFixture();
	const bare = ({ name, description, usedBy, image }: PlanPart) => ({
		name,
		description,
		usedBy,
		image
	});
	const [page, ...sections] = plan.main;
	const saved = [
		savedRow('page')(page),
		...sections.map(savedRow('section')),
		...plan.shared.map(savedRow('shared'))
	].filter((row) => !rows.some((other) => other.part === row.part));
	const basis = { operation: 'change', target: 'hub.page.lists', previous: 'ba5e', change: null };
	return {
		...plan,
		main: plan.main.map(bare),
		shared: plan.shared.map((part) => ({ ...bare(part), decision: 'reuse' })),
		change: { mode: 'change', basis, regions: [], rows: [...saved, ...rows] }
	} as PublishedPlan;
}

/** A repository whose one commit holds the approved design and the saved change plan run. */
export async function savedChangePlanRepo() {
	const root = await createTempDirectory('saved-change-plan-');
	const plan = savedChangePlanFixture();
	const result = { ...plan, folder: undefined, artboards: undefined };
	const approved = { decision: 'approved', artboards: [{ path: 'designs/lists/A.html' }] };
	mkdirSync(join(root, 'designs/pages'), { recursive: true });
	mkdirSync(join(root, plan.folder), { recursive: true });
	writeFileSync(join(root, 'designs/pages/HubListsPage.json'), JSON.stringify(approved));
	writeFileSync(join(root, plan.folder, 'run.json'), JSON.stringify({ result }));
	const git = (...args: string[]) => execFileSync('git', args, { cwd: root, stdio: 'pipe' });
	git('init', '-q');
	git('add', '.');
	git('-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-q', '-m', 'chore: plan');
	return root;
}

export const changeCoder = {
	codeModel: 'claude-haiku-5-5',
	intelligence: 'medium' as const,
	base: 'ba5e',
	changeOut: '/builds/change',
	exists: (path: string) => path.endsWith('.svelte') && !path.endsWith('DueChip.svelte'),
	blob: (path: string) => `blob:${path.split('/').at(-1)}`
};

export const changeBuild = (plan = changePlanFixture()) =>
	newTaskBuild('zv81my49pj', plan, changeTarget, changeCoder);

export function changeReceipt(plan = changePlanFixture()): LiveReceipt {
	return { ...receiptFixture(), taskBuild: changeBuild(plan) };
}

/** The fake queue plus the change check's report, as the build reads it after a worker turn. */
export function changePorts(
	outcome: Parameters<typeof fakePorts>[0] = {},
	report: (component: string) => ChangeVerdict | undefined = () => undefined
) {
	const fake = fakePorts(outcome);
	const change: TaskBuildPorts['change'] = async (_build, part) => report(part.component);
	return { ...fake, ports: { ...fake.ports, change } };
}
