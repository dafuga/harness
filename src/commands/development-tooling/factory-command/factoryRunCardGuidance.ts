import { z } from 'zod';
import type { PropTarget } from './factoryRunPropDeclarations.types';
const selections = [
	{
		plan: '34bc2c7b3eda31f92a0ab378c99b715caa9bb3f192d59b232ce3aa3e11529a18',
		item: 'plan',
		page: 'HubPlansPage',
		tile: 'PlanProgressTile',
		advice:
			'Keep the PlanProgressTile structure identical in the isolated page loop and standalone tile. Use one progress bar per card directly under its visible fraction. Stack project and status beside the icon, then progress, flexible space, bold title and bottom-left action. Keep all four cards in one 4/2/2 grid. Use openStepsLabel for the Open steps button text and disabled={!row.canOpen} in the grid, disabled={!canOpen} in the single tile. Keep the button visible below the title in both. Draw iconKind chart, list, check and palette as inline SVG. Show completedSteps/totalSteps steps and a proportional progress bar, including zero. Use dark gold for a complete bar. Guard the ratio with a conditional for totalSteps > 0 and use plain arithmetic without Math or other globals. Draw the bar with a width percentage.'
	},
	{
		plan: '22a598de72a44fe52fd074bb1eeb5791d79b003f1469e38981bb902a6add95a5',
		item: 'setting',
		advice:
			'Use iconKind to draw small inline SVG icons for gear, devices, building, monitor. Never print keys. Render title, subtitle, value and the supplied actionLabel at all widths. Never invent a URL. The highlighted standalone tile and page lead must have the same visible gold top border and gold-to-white background gradient. Apply secondary fills only to non-highlighted tiles. Do not use :has() or position selectors that override the highlighted gradient.',
		page: 'HubSettingsPage',
		tile: 'SettingsAccessTile'
	},
	{
		plan: 'db71689a1abc983e53ae5f047a5d6b70830bec6923bb8eb03d85349ad4b34188',
		item: 'agent',
		advice:
			'Use iconKind to DRAW distinct inline SVG icons for compass, clock, globe and mountain. Do not print icon names. Use phoneName on phones. Reserve 116/80/64px between subtitle and cards for the shell switch. Show task above Open chat.',
		page: 'HubAgentsPage',
		tile: 'AgentStatusTile'
	},
	{
		plan: 'bd867c73d275adcd0c30b61761242b910949176f93911769300d3825dc913e96',
		item: 'run',
		advice:
			'Use calendar and sparkle inline SVG source icons, render time with Lisbon and recurrence beneath title. Show the three source buttons All, Tracker and Claude in one pale gray segmented control aligned right of header on wide screens and below on phone. Use data-source, aria-pressed and a high contrast selected white pill with dark text. Use selectedSource to filter actual runs and compute the visible badge, default All. All three labels and Open chat must be visible without clipping at 390px.',
		page: 'HubScheduledPage',
		tile: 'ScheduledRunTile'
	},
	{
		plan: '33e963686bbffc72f169cc976fb18ec2da862f89840757f7369729a347738012',
		item: 'task',
		advice:
			'Use iconKind (document, calendar, house, wheel) to draw the corresponding small line icon in inline SVG, with a generic fallback. Do not print the icon key or compare project names. Reserve about 116px desktop, 80px tablet, 64px phone between subtitle and cards for the switch and its margins.',
		page: 'HubTasksPage',
		tile: 'WorkTaskTile'
	},
	{
		plan: 'fbacc5307f50a5cbb0179ba32330a07334f7b3d9fdd6c8fdd7d55a5ec2faca6e',
		item: 'project',
		advice:
			'Draw the supplied mark (checkerboard of five filled squares, calendar, house) as a crisp inline SVG inside a rounded square. Never print these keys. For a missing mark use the first initial. Keep each identity legible at every width. Keep the count badge beside the heading and the subtitle just below it.',
		page: 'HubProjectsPage',
		tile: 'ProjectSummaryTile'
	}
];

export function selectionGuidance(design: unknown, targets: PropTarget[]): string {
	const parsed = z.object({ planSha256: z.string() }).safeParse(design);
	if (!parsed.success) return '';
	const pin = selections.find((entry) => entry.plan === parsed.data.planSha256);
	if (!pin || targets.length !== 2) return '';
	const page = targets.find(
		(t) => t.path === 'packages/hub/src/built/pages/' + pin.page + '.svelte'
	);
	const tile = targets.find(
		(t) => t.path === 'packages/hub/src/components/projects-sessions/' + pin.tile + '.svelte'
	);
	if (!page?.props.some((p) => p.name === pin.item + 's' && p.type.startsWith('{ id: string;')))
		return '';
	if (!tile?.props.some((p) => p.name === 'id' && p.type === 'string')) return '';
	return cardInstructions(pin);
}

function cardInstructions(pin: (typeof selections)[number]) {
	const action = pin.item === 'plan' ? 'steps' : pin.item;
	const label = ['agent', 'run'].includes(pin.item) ? 'chat' : action;
	const key = 'data-' + pin.item + '-id';
	return [
		'Render the complete responsive card grid in the page and the same individual card in the tile.',
		'The approved selection control is markup for parent event delegation. It must appear on every card in both targets.',
		pin.item === 'setting'
			? 'Render <button type="button" data-setting-id={row.id} disabled={!row.available}>{row.actionLabel}</button> with an inline SVG arrow or download glyph. Use id, available and actionLabel in the tile.'
			: `Render <button type="button" ${key}={row.id}>Open ${label}</button> with the current row identifier. Inside each button after the label draw a right-facing inline SVG arrow with a shaft and chevron, never a text glyph. In the tile use ${key}={id}.`,
		pin.advice,
		'Constrain the standalone tile root with width: 100% and max-width: 320px so its identity, title and button fit together. Never constrain the entire page grid.',
		'The host already supplies all outer insets. Use the full available width with zero outer padding. Reserve space for the switch only on Tasks and Agents. Keep cards square, page and tile titles compact enough to fit narrow cards, and use supplied icons without checking example names.',
		'Match the gold lead button, outlined secondary buttons, distinct icons and sheet spacing, with different pale gray and blue-gray fills on cards 2, 3, 4. Never add event handlers or routing.'
	].join(' ');
}
