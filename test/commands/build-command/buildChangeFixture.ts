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
