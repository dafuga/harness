// Reviewed independently of model inputs. Theme is for the tester only.
export type ReviewedVisualEntry = {
	item: string;
	name: string;
	planCommit: string;
	planSha256: string;
	sheetSha256: string;
	responsiveSheetSha256: string;
	theme?: 'light' | 'dark';
	rows: readonly {
		part: string;
		target: string;
		componentChecks: readonly string[];
		appChecks: readonly string[];
	}[];
};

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
	}
];
