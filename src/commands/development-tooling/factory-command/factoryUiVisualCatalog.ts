import type { ReviewedVisualEntry } from './factoryUiVisualCatalog.types';
import { listVisualEntries } from './factoryUiVisualLists';
import { detailVisualEntries } from './factoryUiVisualDetails';
import { decisionVisualEntries } from './factoryUiVisualDecisions';

export type { ReviewedVisualEntry };

export const reviewedVisualCatalog: readonly ReviewedVisualEntry[] = [
	{
		item: 'xtzw4j',
		name: 'Home',
		planCommit: 'bf8c4638ae901885e0c9502e6c4eca82bd3051f1',
		planSha256: '4446b69777b488f8cad98f0fe1c42e1dda1eb5dad3d625fa07536fc5b1766299',
		sheetSha256: 'c55e0f535f205f7e92464f43c44eeab8d5677d4e088a23a8b85f29378d1ba13c',
		responsiveSheetSha256: '3e1aef87f183c47c81eac36cddd5b0bd5d2a0b90389f0278cc9b86be7b0a55b3',
		theme: 'light',
		rows: [
			{
				part: 'home-dashboard',
				target:
					'packages/reports/src/components/projects-sessions/hub-home/HubHomeDashboard.svelte',
				componentChecks: [
					'Show “Your work, at a glance.” once. The shell supplies the only Home h1, Work / Personal switch and Chief of Staff dock. Do not duplicate them.',
					'Keep four square cards in order, even at zero. Use 4/2/2 columns at 1440/768/390, gaps 20/16/12px and card padding 24/18/12px. Match the warm #f2efe3 canvas and Inter or system sans typography, never default serif.',
					'Each card starts with a rounded icon tile beside two stacked identity labels. Document: Inbox / To review. Circled plus: Work / Projects. Clock: Work / Projects. People: Work / Team.',
					'Near the bottom pair Needs you, Blocked, In progress and Agents with their live counts inline. Bold 24/20/15px labels and larger 1.15em dark gold counts with a small gap. Show 0. Sum work and personal for both.',
					'Keep Open inbox, View task, View tasks and View agents visible with arrows and exact authorized destinations. Gold first action and top accent, outlined secondary actions.',
					'Use separate block-safe containers for computers and quota below the grid, never a paragraph wrapper. Space the centered dot between available summaries. No inline reply list, form or approval. Never hardcode status or counts.'
				],
				appChecks: [
					'Verify a single Home heading, working Work / Personal switch, existing navigation and working dock labeled Chief on phone in the assembled app.',
					'Verify summary-only integration separates linked-computer status from actionable replies and quota details. Check live values, all four destinations and zero counts in the app.'
				]
			},
			{
				part: 'CardFrame',
				target: 'packages/hub/src/built/components/shared-primitives/CardFrame.svelte',
				componentChecks: [
					'Review only the standalone shared fallback. Preserve heading, count and rows with title, dueLabel and sourceLabel. Keep heading and count together, including zero, with clear spacing and sans typography. No dashboard grid, invented links or controls.'
				],
				appChecks: [
					'CardFrame is not mounted on Home. ReminderGroupCard uses it only without children. Its isolated capture cannot prove Home or the live reminder callers.'
				]
			}
		]
	},
	...listVisualEntries,
	...detailVisualEntries,
	...decisionVisualEntries,
	{
		item: 'djpf3t',
		name: 'ProjectDetail',
		planCommit: 'a33f306f36eca34c7e886e41a29fd0cc149d3c39',
		planSha256: '4d50838778b4c644ff0cba1f0f5d879ea3fa1f2b3e0b3bd9b608f543e91a272c',
		sheetSha256: 'bae6f2e19f444e59751c1260367e16f083e698216644901eef1e3e5b93f434fb',
		responsiveSheetSha256: '64d0bac080812848c5e856b035f81597a21007877a126407e2a5a06e31e09099',
		theme: 'light',
		rows: [
			{
				part: 'project-identity-actions',
				target: 'packages/hub/src/built/pages/HubProjectDetailPage.svelte',
				componentChecks: [
					'Use the selected project mark or initial, name, actual app count including zero, and description. Place Back to Projects before the identity and Open project before the tabs. Preserve typed actions and leave unavailable actions unavailable.',
					'Show Apps then Change history. Use only authorized app summaries and supplied history. Distinguish empty results from unavailable data. No sample values, inline forms, invented routes or new access.',
					'Use the approved light layout with 3/3/2 app columns at 1440×900, 768×1024 and 390×844.'
				],
				appChecks: [
					'Enter from Projects through HubHomeDialogs and HubHomeProjects. Verify the selected project, real count, both tabs, authorized history and missing data at all three sizes. Exercise Back to Projects and Open project through existing actions.'
				]
			},
			{
				part: 'project-apps-history',
				target: 'packages/hub/src/components/projects-sessions/ProjectAppTile.svelte',
				componentChecks: [
					'Render one supplied app icon, name, platform and Open action per card. Preserve the typed caller contract. Keep Open unavailable without an authorized destination. Do not repeat tabs or history in a tile.'
				],
				appChecks: [
					'Verify the Apps grid belongs to the selected project, Open uses each existing app destination and switching to Change history replaces the grid.'
				]
			},
			{
				part: 'HubFrame',
				target: 'packages/hub/src/components/shared-primitives/HubFrame.svelte',
				componentChecks: [
					'Reuse HubFrame unchanged. Preserve section and children, existing branding and account controls. Keep project content in the caller.'
				],
				appChecks: [
					'Verify the existing Hub shell, navigation and floating Chief of Staff control labeled Chief on phone across all three sizes.'
				]
			}
		]
	},
	{
		item: '4xvec2',
		name: 'Reminders',
		planCommit: 'beee60feae8208b949bf6a29d5b71633a271bad4',
		planSha256: '7ec38c714e3c06815f5de0aed5bbc18367f15c1f3c45722c75483c91d2ea0cb2',
		sheetSha256: 'e2243fbac20dfe4a543989af13a65bfcd556e76ff6969d8667590ac09635a85f',
		responsiveSheetSha256: '689ced787be98723ba1a6d5a8f473d3ba6dbbd5acaf88d3a802bdbe012321866',
		theme: 'light',
		rows: [
			{
				part: 'reminders-heading',
				target: 'packages/hub/src/components/projects-sessions/ReminderAgendaTile.svelte',
				componentChecks: [
					'Render one supplied due time, project, title and Open action per reminder tile. Preserve the typed tile API and unavailable actions. Do not repeat page titles, day summaries or controls inside tiles.'
				],
				appChecks: [
					'Verify Open selects the correct scoped reminder and preserves Done and Snooze through reminder details.'
				]
			},
			{
				part: 'today-reminder-agenda',
				target: 'packages/hub/src/built/pages/HubRemindersPage.svelte',
				componentChecks: [
					'Lay out the supplied agenda in due-time order with 4/2/2 columns at 1440×900, 768×1024 and 390×844. Highlight the first tile. Keep controls clear of the grid. Use declared app tokens and standard breakpoints.',
					'Preserve typed callers. Distinguish an empty agenda from unavailable data. Never hardcode dates, reminders or counts. Keep forms outside lists and cards.'
				],
				appChecks: [
					'Mount via the HubHome builtReminders override and HubBuiltReminders. Verify a single Reminders heading above the agenda, clear of controls and tiles, using the existing shared API. Show the real day, Lisbon and Today when applicable. Verify Europe/Lisbon dates and times.',
					'Exercise the one Work / Personal switch, live scoped values, navigation and actions at all three sizes. Retain the Hub shell and floating Chief of Staff control labeled Chief on phone.'
				]
			},
			{
				part: 'NewReminderButton',
				target: 'packages/hub/src/built/components/shared-primitives/NewReminderButton.svelte',
				componentChecks: [
					'Reuse the shared button unchanged with the supplied label and onclick contract. Do not add a form or invent an action.'
				],
				appChecks: [
					'Verify one New reminder action outside the list, full width on phone. Open the existing creation flow separately and keep unavailable actions unavailable.'
				]
			}
		]
	},
	{
		item: '2ymwv1',
		name: 'Plans',
		planCommit: '09e43371296cef65b5348af3e374da7949e5bad0',
		planSha256: '34bc2c7b3eda31f92a0ab378c99b715caa9bb3f192d59b232ce3aa3e11529a18',
		sheetSha256: '770b1b9ecd0e48658a23d9e29a634e96f38fbbfe97ccb10d0038ce142af981ca',
		responsiveSheetSha256: '5cbfdc3c703c02041422576b3b9dd3dc302e1edac754e8b17fd15a4c361b9755',
		theme: 'light',
		rows: [
			{
				part: 'plans-overview',
				target: 'packages/hub/src/built/pages/HubPlansPage.svelte',
				componentChecks: [
					'Show Plans with the actual plan count including zero and the subtitle “Project plans, progress and next steps.” Keep supplied order in 4/2/2 columns at 1440×900, 768×1024 and 390×844. Highlight the first card in gold.',
					'Preserve typed APIs and use PlanProgressTile for progress. Never hardcode sample projects, counts or states. Keep forms outside lists. Generate only prepared targets.'
				],
				appChecks: [
					'Navigate through HubHome and mount the Plans override through HubPersonalWorkspace. Preserve HubHomeDialogs and HubHomePlans actions. Verify Work / Personal scope, live plans and counts. Capture the page in the existing Hub shell at all three sizes with the floating Chief of Staff control labeled Chief on phone.'
				]
			},
			{
				part: 'plan-progress-tiles',
				target: 'packages/hub/src/components/projects-sessions/PlanProgressTile.svelte',
				componentChecks: [
					'Show the supplied project label, status, plan title and optional summary. Show completed and total steps as a fraction with a matching dark gold completed bar. Show zero accurately. Mark unknown progress unavailable without inventing steps or ratios.',
					'Use only the existing Open steps handler for this plan. Keep unavailable actions unavailable. No editing, approvals, forms or invented routes.'
				],
				appChecks: [
					'Compare fractions and bars with live step data, including zero and unknown progress. Verify Open steps opens the existing steps view for the selected plan only and stays unavailable without its handler.'
				]
			},
			{
				part: 'CardFrame',
				target: 'packages/hub/src/built/components/shared-primitives/CardFrame.svelte',
				componentChecks: [
					'Reuse CardFrame unchanged. Preserve the supplied heading, count including zero and rows with title, dueLabel and sourceLabel. Keep plan-specific content in the caller.'
				],
				appChecks: [
					'Verify PlanProgressTile owns plan progress and actions in the assembled grid. Confirm the shared frame and its existing callers remain unchanged.'
				]
			}
		]
	}
];
