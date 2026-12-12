import type { ReviewedVisualEntry } from './factoryUiVisualCatalog';

const grid =
	'Use the light warm #f2efe3 canvas and Inter or system sans. Keep rounded square cards in reading order in 4/2/2 columns at 1440×900, 768×1024 and 390×844. Keep zero counts visible, distinguish empty from unavailable data and never fill gaps with examples. No forms in lists, sheet captions or duplicate shell controls.';
const tile =
	'Use light neutral surfaces, a gold top edge, soft gold fade and filled arrow button on the highlight, outlined arrow buttons elsewhere. Keep the action readable and keyboard accessible even on phone. Show unavailable states honestly. No forms, invented actions or sample values.';
const shell =
	'Verify the existing HubHome override through HubPersonalWorkspace, unchanged routing, navigation and floating Chief of Staff control labeled Chief on phone above the bottom bar. Shell and live actions need separate app proof.';

const sectionHeading = {
	part: 'SectionHeading',
	target: 'packages/hub/src/built/components/shared-primitives/SectionHeading.svelte',
	componentChecks: [
		'Preserve the required title string and groups string array. Show the supplied title once in bold sans and allow group headings to wrap. Keep page counts, subtitles and controls outside this shared primitive.'
	],
	appChecks: ['Verify existing SectionHeading callers and heading hierarchy in the assembled app.']
};

const cardFrame = {
	part: 'CardFrame',
	target: 'packages/hub/src/built/components/shared-primitives/CardFrame.svelte',
	componentChecks: [
		'Review the standalone shared fallback. Keep its typed API and required fields unchanged. Pair heading and count strings, including zero, and render rows with title, dueLabel and sourceLabel strings in order. Keep clear spacing and sans typography. No page actions or sample data.'
	],
	appChecks: [
		'Verify existing CardFrame callers in the app. A standalone capture cannot prove a list tile or its actions.'
	]
};

export const listVisualEntries: readonly ReviewedVisualEntry[] = [
	{
		item: 'dg19eh',
		name: 'Agents',
		planCommit: '58dd0beda2a8c635e7124a8d57d11b3c77e8bede',
		planSha256: 'db71689a1abc983e53ae5f047a5d6b70830bec6923bb8eb03d85349ad4b34188',
		sheetSha256: '75c745a121cd2031956bca0a42039c2e0dba3fc76699fe5fe4f2a01188b7b726',
		responsiveSheetSha256: 'a234ed3a17f257e1ff3151fab64c128594949a5a3957e2f1b298d733316ca8bb',
		theme: 'light',
		rows: [
			{
				part: 'agents-heading-and-scope',
				target: 'packages/hub/src/built/pages/HubAgentsPage.svelte',
				componentChecks: [
					'Show Agents once above “Your team, ready when you are.” on the warm light canvas in sans type. Leave space for the shell’s Work / Personal switch. No duplicate controls or inline forms.',
					'Lay out the supplied cards in order in 4/2/2 columns at 1440/768/390. Keep the last row clear of the phone dock. Never pad the grid with sample agents.'
				],
				appChecks: [
					shell,
					'Navigate to the agents override and preserve HubPersonalAgentsView. Verify one working Work / Personal switch, full width on phone. Check that only real scoped agents appear with current status and task after switching scope.'
				]
			},
			{
				part: 'agent-status-tiles',
				target: 'packages/hub/src/components/projects-sessions/AgentStatusTile.svelte',
				componentChecks: [
					'The reference shows Chief of Staff (Chief on phone), Astra, Ember, Terra. Use supplied summaries. Place the icon beside the name and availability state, with the bold task or role above Open chat and its arrow.',
					'Highlight only the first card in gold. Keep the remaining actions outlined. No inline forms, identity lookup or hardcoded production rows.',
					tile
				],
				appChecks: [
					'Verify Open chat uses the existing action for the selected agent in the single chat overlay. Check each scope and confirm no new composer or API changes.'
				]
			},
			sectionHeading
		]
	},
	{
		item: '354k7v',
		name: 'Tasks',
		planCommit: '2446d299ed2c16e7c58bbc7baa188aae1014eaf3',
		planSha256: '33e963686bbffc72f169cc976fb18ec2da862f89840757f7369729a347738012',
		sheetSha256: '9efb30b506d705c592bffe24c7d617fffacf9efcb1ed0f6180d818f21440b60d',
		responsiveSheetSha256: 'fbdc41077de193358097bc58586a968e5c9c39f401edc6f587b87a6e0e52b6d4',
		theme: 'light',
		rows: [
			{
				part: 'tasks-heading-and-scope',
				target: 'packages/hub/src/built/pages/HubTasksPage.svelte',
				componentChecks: [
					'Show Tasks once. Put the real visible task count in the subtitle “<count> tasks across your workspaces.” Use singular for one. Leave room below for the existing Work / Personal switch without recreating it.',
					grid
				],
				appChecks: [
					shell,
					'Check the tasks override and one working Work / Personal switch in HubPagesShell, full width on phone. Confirm scope changes update the count and selected tasks.'
				]
			},
			{
				part: 'task-cards',
				target: 'packages/hub/src/components/projects-sessions/WorkTaskTile.svelte',
				componentChecks: [
					'Place the project icon beside the project label and actual status stacked above the bold task title. Highlight from real task state. Put Open task and its arrow below the title.',
					tile
				],
				appChecks: [
					'Verify Open task selects the correct task through HubPersonalBoardView and retains existing detail actions.'
				]
			},
			sectionHeading,
			cardFrame
		]
	},
	{
		item: '5t46ch',
		name: 'Projects',
		planCommit: 'a79b5e86ebeffd8ab8df587fec037938212eb54a',
		planSha256: 'fbacc5307f50a5cbb0179ba32330a07334f7b3d9fdd6c8fdd7d55a5ec2faca6e',
		sheetSha256: '8957f7f4b7a3b736e594863c8b0ea9a5f37b9ec4c452ec4d4ffe7e53b77c2f44',
		responsiveSheetSha256: '498945d0b37ef11a68bc3256cfe3b050cb968077d1f0884fabf53886c57ec3ce',
		theme: 'light',
		rows: [
			{
				part: 'projects-overview',
				target: 'packages/hub/src/built/pages/HubProjectsPage.svelte',
				componentChecks: [
					'Show Projects once with a small gold badge beside it for the real visible project count. Put “Shared workspaces and recent activity.” directly below.',
					grid
				],
				appChecks: [
					shell,
					'Check the projects override, count against visible projects, existing project selection and detail navigation.'
				]
			},
			{
				part: 'project-summaries',
				target: 'packages/hub/src/components/projects-sessions/ProjectSummaryTile.svelte',
				componentChecks: [
					'Use the supplied mark or a single initial beside the name. Under the name pair the actual app count and sharing status with a centered dot. Show the latest supplied shared activity in bold above Open project. Highlight the lead tile. Never invent activity or fetch extra account data.',
					tile
				],
				appChecks: [
					'Verify Open project uses the existing selected-project action through HubHomeProjects and HubHomeDialogs for the correct project.'
				]
			},
			cardFrame,
			sectionHeading
		]
	},
	{
		item: 'fgjjp9',
		name: 'Scheduled',
		planCommit: '981f884dfe7682874a4b82de0d8d804f582948a1',
		planSha256: 'bd867c73d275adcd0c30b61761242b910949176f93911769300d3825dc913e96',
		sheetSha256: '2b5d66e0bd82e05a1dd04463d8f7369893d48f0593cf0dc7fca9f71d184c1c0e',
		responsiveSheetSha256: '434c99fcc03c963017760d49b518aaf5bdf20eeaec2bfe14959398179ac1f515',
		theme: 'light',
		rows: [
			{
				part: 'scheduled-overview',
				target: 'packages/hub/src/built/pages/HubScheduledPage.svelte',
				componentChecks: [
					'Show Scheduled once with the real visible upcoming run count in a gold badge. Below, show “Upcoming runs · Lisbon ·” followed by today’s weekday, day and month in Europe/Lisbon.',
					'Keep the accessible All, Tracker and Claude source filter to the right on desktop and tablet, below on phone. Show the selected segment clearly. Filter actual upcoming runs by source only.',
					grid
				],
				appChecks: [
					shell,
					'Verify the scheduled override, real source filtering, count and local date in the app.'
				]
			},
			{
				part: 'scheduled-run-tiles',
				target: 'packages/hub/src/components/projects-sessions/ScheduledRunTile.svelte',
				componentChecks: [
					'Show the source icon beside the source and 24-hour Lisbon time labeled Lisbon. Near the bottom stack the bold run title, supplied recurrence and Open chat with an arrow. Highlight the lead run. No invented services, overdue states or scheduling controls.',
					tile
				],
				appChecks: [
					'Verify Open chat uses the existing HubHomeSchedule and HubHomeDialogs actions and opens the correct run’s chat.'
				]
			},
			cardFrame
		]
	}
];
