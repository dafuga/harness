import type { ReviewedVisualEntry } from './factoryUiVisualCatalog';

const shell =
	'Verify the existing Hub shell, navigation and one working floating Chief of Staff control labelled Chief on phone. Check that it clears the content and bottom navigation.';
const layout =
	'Match the warm #f2efe3 canvas and dark sans-serif type at 1440×900, 768×1024 and 390×844. Leave navigation and the floating dock to the shell. Omit sheet captions.';
const frame = {
	part: 'CardFrame',
	target: 'packages/hub/src/built/components/shared-primitives/CardFrame.svelte',
	componentChecks: [
		'Review the standalone fixed list only. Leave its API unchanged. Keep heading and count together, including zero, above rows with title, dueLabel and sourceLabel. Keep existing callers intact. No new controls or forms.'
	]
};

const settingsCards = [
	'Pair rounded icon tiles with stacked labels in this order. Gear for Theme / This device with Appearance, devices for Devices / Signed in with Manage, building for Projects / Shared with Open, monitor for Harness / macOS with Mac app and Download.',
	'Show the current device theme, signed-in device count and visible shared project count in bold near the bottom, above each action. Keep units inline, including zero. Mark missing values unavailable. Never substitute sample data.',
	'Use a gold top accent, soft gold fade and filled Appearance button on the first card. Outline the other actions on pale cards. Use right arrows for Appearance, Manage and Open, and a download icon for Download. Disable missing destinations and unavailable downloads. Never invent URLs or actions.'
];

export const detailVisualEntries: readonly ReviewedVisualEntry[] = [
	{
		item: 'a732d4',
		name: 'TaskDetail',
		planCommit: '67ee9b8e9c3835eb3f71ac94281ae066d4f51c0d',
		planSha256: '86822544045c51d1cf0843b99603be9fc310775d8c30f3e154f20c3eaf2e5448',
		sheetSha256: '24a7ee9a77cbf0f1b62619fb64d24e0e08054503def7e3ac809817870c9fd1b1',
		responsiveSheetSha256: '572851bcdc466987fa54fa110f08dab74e34cbff56f80dac7f54539849f6609c',
		theme: 'light',
		rows: [
			{
				part: 'task-heading',
				target: 'packages/hub/src/built/pages/HubTaskDetailPage.svelte',
				componentChecks: [
					layout,
					'Show Back to Tasks as a left arrow and Tasks above the selected authorized task. Pair its real project mark with the small uppercase project name above the bold task title. Align the current status pill and dot to the right. Let the title wrap on phone without clipping the status.',
					'Keep a single column with one TaskDetailStatus below the heading. Never mount CardFrame here or duplicate the status card. Show unavailable state when task data is missing. Disable missing navigation. Never invent a task, status or route.'
				],
				appChecks: [
					'Verify the existing HubHome selection through HubPersonalBoardView, HubHomeBoard and HubHomeBoardDetail opens the authorized task. Check Back to Tasks restores the selection through existing navigation.',
					shell
				]
			},
			{
				part: 'task-status',
				target: 'packages/hub/src/components/projects-sessions/TaskDetailStatus.svelte',
				componentChecks: [
					'TaskDetailStatus owns one single-column status card at all three widths. Use a pale rounded card with thin dividers, left aligned up to 760px wide and fluid on smaller screens. Do not mount CardFrame.',
					'Place the agent initial, Agent label and real name on the left and Started with the actual start time in Europe/Lisbon on the right. Below, show Current work above the bold live description, then a note icon and the latest visible note. Omit missing timestamps and notes. Show unavailable state for missing agent or work. Never invent values or timestamps.',
					'Finish with one wide gold Open chat button, 44px tall with a chat icon, spanning the card interior. Disable it when the existing action is unavailable. No new chat flow, composer, form or history list.'
				],
				appChecks: [
					'Check the selected task values, Lisbon time and note visibility against real data. Verify Open chat opens the existing agent chat overlay for that task and missing access prevents the action.'
				]
			},
			{
				...frame,
				appChecks: [
					'Verify CardFrame is not mounted on TaskDetail. The repeated crop represents the single TaskDetailStatus card. Check the original list callers separately.'
				]
			}
		]
	},
	{
		item: 'y7jdbg',
		name: 'Settings',
		planCommit: '8b5e5eec3de1dbd9b9b5b123bb638ce1618d2253',
		planSha256: '22a598de72a44fe52fd074bb1eeb5791d79b003f1469e38981bb902a6add95a5',
		sheetSha256: '0783766e175db40c06d7371482472785fe662fd68382f8ae98c5aff4590df1ab',
		responsiveSheetSha256: 'ae4b764320049005e76e452b28713cfbad2b1f53119d8275ef6bae9e7d398ea1',
		theme: 'light',
		rows: [
			{
				part: 'settings-overview',
				target: 'packages/hub/src/built/pages/HubSettingsPage.svelte',
				componentChecks: [
					layout,
					'Show one Settings heading above “Your preferences and connected tools”. Render exactly four square cards in a single grid with 4/2/2 columns at desktop/tablet/phone widths. Use gaps of 20/16/12px and padding of 24/18/12px respectively.',
					...settingsCards,
					'No profile, account access or extra destinations. Keep settings changes and forms outside the card list.'
				],
				appChecks: [
					'Verify the real HubHome settings override through HubPersonalWorkspace keeps the existing route and access checks. Confirm the current theme and authorized counts including zero.',
					shell
				]
			},
			{
				part: 'settings-access-cards',
				target: 'packages/hub/src/components/projects-sessions/SettingsAccessTile.svelte',
				componentChecks: [
					'Review the supplied tile variants within the four-card 4/2/2 layout. Use sans-serif type and keep the 44px actions readable on phone. Never duplicate the grid in a tile or add inline forms, profile or account features.',
					...settingsCards
				],
				appChecks: [
					'Verify the existing Appearance settings, device management and Projects destinations with live access checks. Confirm Download uses the existing Harness Mac app download only when available. Check disabled actions cannot navigate.'
				]
			},
			{
				...frame,
				appChecks: [
					'Verify the existing shared list callers are unchanged. The Theme crop belongs to the Settings grid. It does not authorize changing CardFrame into a settings tile.'
				]
			}
		]
	}
];
