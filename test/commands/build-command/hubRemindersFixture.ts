import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import type { PublishedPlan } from '../../../src/commands/development-tooling/build-command/buildTask.types';
import type { PlanMarks } from '../../../src/commands/development-tooling/build-command/componentRegistry.types';
import { withPlanMarks } from '../../../src/commands/development-tooling/build-command/componentRegistryPlan';
import type { DesignSight } from '../../../src/commands/development-tooling/build-command/part-tester/designSight.types';

const dir = resolve('test/commands/build-command/fixtures/hub-reminders-page/run-HrIDzp');
const read = (name: string) => JSON.parse(readFileSync(join(dir, name), 'utf8'));

/** Real plan outputs from HubRemindersPage run-HrIDzp (krqtcj). */
export function remindersPlanFiles() {
	const check = read('check.json') as { visual: { name: string; elementIds: string[] }[] };
	const elements = read('elements.json') as {
		id: string;
		parent: string;
		tag: string;
		role: string;
		label: string;
		text: string;
		rect: { x: number; y: number; width: number; height: number };
	}[];
	const marks = read('shared-components.json') as PlanMarks;
	const raw = read('run.json').result as PublishedPlan;
	const plan: PublishedPlan = withPlanMarks(
		{ ...raw, folder: 'output/build-plans/HubRemindersPage/run-HrIDzp', artboards: [] },
		marks
	);
	const artboard2 = readFileSync(join(dir, 'artboard-2.html'), 'utf8');
	return { check, elements, marks, plan, artboard2 };
}

const seen = ([text, x, y, w, h, role]: [string, number, number, number, number, string?]) => ({
	...(role ? { role } : {}),
	...{ text, edges: [x, y, x + w, y + h] as [number, number, number, number] }
});

/** Phone sight matching artboard-2.html top header and body rows from run-HrIDzp. */
export const remindersPhoneDesign = {
	width: 390,
	height: 844,
	headerBox: { x: 0, y: 0, width: 390, height: 56 },
	sight: {
		texts: [
			seen(['Reminders', 16, 16, 105, 24]),
			seen(['1', 236, 13, 6, 12]),
			seen(['3', 280, 13, 6, 12]),
			seen(['2', 324, 13, 6, 12]),
			seen(['1', 368, 13, 6, 12]),
			seen(['11 in the next 14 days · 2 due now', 16, 86, 204, 16]),
			seen(['New reminder', 265, 85, 94, 17]),
			seen(['Home', 20, 816, 30, 12]),
			seen(['3', 135, 780, 6, 12]),
			seen(['Tasks', 110, 816, 32, 12]),
			seen(['2', 238, 780, 6, 12]),
			seen(['Reminders', 200, 816, 56, 12]),
			seen(['Agents', 300, 816, 38, 12])
		],
		controls: [
			seen(['1 laptop overloaded', 206, 6, 44, 44, 'button']),
			seen(['3 need you', 250, 6, 44, 44, 'button']),
			seen(['2 reminders due', 294, 6, 44, 44, 'button']),
			seen(['1 login needed', 338, 6, 44, 44, 'button']),
			seen(['New reminder', 250, 72, 124, 44, 'button']),
			seen(['Home', 10, 776, 80, 56, 'button']),
			seen(['3 Tasks', 100, 776, 80, 56, 'button']),
			seen(['2 Reminders', 190, 776, 80, 56, 'button']),
			seen(['Agents', 280, 776, 80, 56, 'button'])
		],
		icons: [
			{
				edges: [216, 16, 240, 40] as [number, number, number, number],
				points: [0, 0, 100, 100],
				by: '1',
				mark: '<svg viewBox="0 0 24 24"><rect x="3" y="4" width="18" height="12" rx="2"/><path d="M8 20h8M12 16v4"/></svg>'
			},
			{
				edges: [260, 16, 284, 40] as [number, number, number, number],
				points: [0, 0, 100, 100],
				by: '3',
				mark: '<svg viewBox="0 0 24 24"><rect x="3" y="4" width="5" height="16" rx="1"/><rect x="10" y="4" width="5" height="10" rx="1"/><rect x="17" y="4" width="4" height="13" rx="1"/></svg>'
			},
			{
				edges: [304, 16, 328, 40] as [number, number, number, number],
				points: [0, 0, 100, 100],
				by: '2',
				mark: '<svg viewBox="0 0 24 24"><path d="M6 16V11a6 6 0 0 1 12 0v5l1.5 2h-15z"/><path d="M10 20a2 2 0 0 0 4 0"/></svg>'
			},
			{
				edges: [348, 16, 372, 40] as [number, number, number, number],
				points: [0, 0, 100, 100],
				by: '1',
				mark: '<svg viewBox="0 0 24 24"><path d="M14 4h4a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-4"/><path d="M4 12h11M11 8l4 4-4 4"/></svg>'
			}
		]
	} satisfies DesignSight
};
