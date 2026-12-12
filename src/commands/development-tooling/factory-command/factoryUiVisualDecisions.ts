import type { ReviewedVisualEntry } from './factoryUiVisualCatalog';

const sharedFrame = {
	part: 'CardFrame',
	target: 'packages/hub/src/built/components/shared-primitives/CardFrame.svelte',
	componentChecks: [
		'Preserve the shared CardFrame API and required types. Show the supplied heading and count together, including zero, above rows with title, dueLabel and sourceLabel. Keep clear spacing and sans typography. No page-specific props, controls or example content.'
	],
	appChecks: [
		'Verify existing callers with their actual data in the app. A standalone shared frame cannot prove the page layout or actions.'
	]
} as const;

export const decisionVisualEntries: readonly ReviewedVisualEntry[] = [
	{
		item: '8ag3qc',
		name: 'Vault',
		planCommit: 'f03368d1875e70032c6935ac38b20191b5b8854e',
		planSha256: '4236cdbc7f1327aee91a57f163f9a90fba5f5c74f0ec8c0ae02850b503f5bd97',
		sheetSha256: '33217535c32b1c74c39e73474bc87073ac0c65d7e7d6340c5e8b81777f9aa4a7',
		responsiveSheetSha256: '5cac806d23e277c47e456db9373bf483f3f6a057a859f637b5516ffcb4952075',
		theme: 'light',
		rows: [
			{
				part: 'vault-heading-controls',
				target: 'packages/hub/src/components/projects-sessions/VaultView.svelte',
				componentChecks: [
					'Show a single Vault heading above “Pending requests · Approval happens on your phone”. Use dark Inter or system sans on #f2efe3. No duplicate header, navigation, scope switch or sheet captions.',
					'Pair the left-arrow Back to Home control with the rounded Pending / History selector. Align right on desktop, below the heading on tablet, then stack with a full-width selector on phone. Show Pending selected initially. Keep unsupported actions unavailable and never fabricate history.'
				],
				appChecks: [
					'Verify the real HubHome onOpenVault entry through HubPersonalWorkspace and HubPagesShell, sidebar, tablet rail and phone More. Check Back to Home and selection behavior with the real route and available data.'
				]
			},
			{
				part: 'vault-requests',
				target: 'packages/hub/src/components/projects-sessions/VaultRequests.svelte',
				componentChecks: [
					'Render only supplied authorized requests. Use 4/2/2 columns at 1440/768/390 with 20/16/12px gaps and rounded square cards. Show an empty or unavailable state without summaries. Never copy examples, invent requests or fetch identity, account or credential data.',
					'Place a rounded icon tile beside the agent and smaller status. Anchor the bold task and arrowed Review pill near the bottom. Match the first card’s gold top accent and pale wash, then light surfaces and outlined pills. Use dark sans text on the warm canvas and keep labels readable on phone.',
					'Keep approval on the phone with no list form or web approval. Review stays unavailable without the existing native handoff. No new launcher, route or callback.'
				],
				appChecks: [
					'Verify actual supplied summaries and empty state. Test Review only through the available native Vault handoff. No web history, per-request detail or approval is implied.'
				]
			},
			{
				part: 'vault-chief',
				target: 'packages/hub/src/components/projects-sessions/VaultChief.svelte',
				componentChecks: [
					'Reserve space for the existing floating Chief of Staff control, labeled Chief on phone. Match its dark pill and gold chat icon above the lower-right navigation when supplied. Never add a second dock, inert copy or launcher.'
				],
				appChecks: [
					'Verify one working Chief of Staff control in the actual shell, compact Chief on phone, clear of the cards and More navigation. Shell behavior remains unobserved here.'
				]
			},
			sharedFrame
		]
	},
	{
		item: 'wmx0dz',
		name: 'NeedsYouAnswer',
		planCommit: '3cdd471fe0c9677b36fbf063cd12e8bb81877baa',
		planSha256: '750ee6571e1538e2bcb6163b9fc566e21eae1ea9a2b055ad0ef0592d9b559bd8',
		sheetSha256: 'fdb4ec1241d81b8ffe31dcdf784c392413c30a2afa3cbdacce18d5ba0ce07251',
		responsiveSheetSha256: '1cfb941f4f9f0a6409e5aca03fc0168d4f0be09d3f4d557881435998c80b1fd0',
		theme: 'light',
		rows: [
			{
				part: 'answer-page',
				target: 'packages/hub/src/built/pages/HubNeedsYouAnswerPage.svelte',
				componentChecks: [
					'Compose Back to Needs you, project identity, question, summary and choices once in that order. Use only supplied authorized data and an unavailable state for a missing question or action. Never hardcode a decision.',
					'Use 3/3/stacked choices at 1440/768/390. Keep equal columns on desktop and tablet, then a single full-width stack on phone. Use #f2efe3 and Inter or system sans. No copied sheet captions, duplicate h1, navigation, scope switch or dock.'
				],
				appChecks: [
					'Verify live entry through HubHomeCards, HubHomeNeedsYou and HubHomeAsk. Preserve route, question state, focus, back action and existing response handlers. Check the existing shell and working Chief of Staff dock labeled Chief on phone.'
				]
			},
			{
				part: 'question-context',
				target: 'packages/hub/src/components/projects-sessions/NeedsYouPrompt.svelte',
				componentChecks: [
					'Place the left-arrow Back to Needs you action above a compact project icon and name, then a prominent bold question and smaller muted summary. Keep generous vertical separation and wrap text on narrow screens.',
					'Use only the supplied project identity and question. Show unavailable when missing and never substitute an example or invent a back destination.'
				],
				appChecks: [
					'Verify the real project, question, summary and return to the correct list with focus restored in the app.'
				]
			},
			{
				part: 'answer-choices',
				target: 'packages/hub/src/components/projects-sessions/NeedsYouChoice.svelte',
				componentChecks: [
					'Render only offered choices in order. Use three equal columns on desktop and tablet and stack on phone. Keep a bold label above supporting text in each rounded light card. Allow wrapping. Only the recommended choice gets the small gold Recommended badge, top accent and pale wash.',
					'Make the whole card tappable and keyboard accessible with visible focus when enabled. Use existing handlers only. Show unavailable for missing actions. Other opens a separate answer dialog with no list form. Never add options, preselect an answer or auto-submit.'
				],
				appChecks: [
					'Test keyboard and tap responses with existing handlers in the app. Check that Other opens the separate dialog and submission requires explicit user action.'
				]
			},
			sharedFrame
		]
	}
];
