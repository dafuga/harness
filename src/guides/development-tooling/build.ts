// @harness-uid u_jblqm64oc6
import type { Guide } from './guide.types';

export const buildGuide: Guide = {
	topic: 'build',
	summary: 'Save the approved design, plan from its pictures, and start a tracked build.',
	steps: [
		'Run harness plan page <name> to find its saved design and infer data needs, page sections and shared controls. The receipt records the pictures, planning calls and actual cost.',
		'harness plan page <name> ends by flagging "Review the plan (<plan commit>)?" on the tracker item "Review plan: <name>" to Chief of Staff, with a table of every part, its crop as a picture and its reuse mark, shared and new parts first; the run\'s review.json names that ask. harness plan page <name> --shared-only posts it for a plan that has none or whose marks changed.',
		'A build refuses a plan until that ask is answered Approve by Daniel, or "approved for Daniel (pilot rule)" by Chief of Staff on Reminders, WorkDialog or Tasks only, and refuses it again if a reviewed plan file, its marks or the saved design changed since.',
		'Run harness design page <name> first. Approved designs are saved by exact name and revision; the plan command requires this manifest.',
		'Run a dry run in a Git checkout to resolve a component, page or feature at HEAD. Choose a registered ID if the name is ambiguous.',
		'A live request records the inventory at build/<item>:build.json. When a run ends, passed or failed, the build pushes that branch to origin itself, never forced: a refused push is reported with the command to make it and changes no outcome, harness build continue pushes an unpublished receipt again, and a MOCK worker rehearsal pushes only to a repository on this computer. Fetch that branch to read the same receipt from another checkout. Use the full tracker ID returned by the command.',
		'A page with a published plan is built in dependency waves: parts whose parts below are built run at once (--concurrency, default 12), each attempt reserves --reserve-usd of the budget first, and a wave lands before its parents start. Pass --parts <names> to build a comma-separated subset of parts, and pass --concurrency on build continue to adjust the wave limit.',
		'A plan marks every part against the project-wide list of shared components that harness.build.json names under registry: reuse-existing (a build passed it; pinned to a branch and commit), reuse-planned (an earlier page plan proposed it), new-shared (this plan proposes it and writes it to the list as PLANNED, first writer wins) or page-specific. The marks are saved beside the plan as shared-components.json: commit that file with the plan. Run harness plan page <name> --shared-only to mark an already published plan without a model call; pass --target <route file> for a page that has no route yet, so its package is known.',
		"The build follows those marks and decides no reuse of its own. A reuse-existing part is brought from its pin and judged against this page's crop with no task and no model call; a shared component that is not this page's drawing fails as differs and is never rebuilt, edited or copied (a layout part that differs is extended for the page by one additive edit). A part's brief names only the shared components the plan marked for it; every other importable component stands in the plan's reuse.md. A reuse-planned part waits for the one build of the page that planned it: the build ends build-blocked, and harness build continue uses it once it exists. A new-shared part is built once and, as its wave lands, flipped to EXISTING and pushed to the shared branch: its file, its test, its unit manifest and its entry. Every file it imports must be there too: a shared component the branch lacks is brought first, unchanged from its pin, in a commit that names the pin, and its pin moves to that commit. An import that is neither on the shared branch nor EXISTING in the list stops the flip: nothing is pushed, the component stays PLANNED and the part's receipt and a tracker note give the reason. A plan without marks builds as before.",
		"A component reused as it is was built with another page's content, so it is judged on its own rows only: the style of its crop root (background, border, corners, padding and text, not its size). The texts and controls inside it, the size that follows from them and its picture are left to the parts above it that this build makes and judges in full, and only when the fixed rows of such a part hold the same rows; a row no such part holds leaves nothing out and the component is judged in full. The verdict notes and the receipt line name what was judged, what was left and to which parts. A component that exports examples.<Page> for this page is judged in full with it. Own rows that differ are a real variant: differs, as before.",
		'Run harness plan shared to read the list. harness plan shared add <file> --alias <names> lists a component a commit already holds, with the other names plans give it; harness plan shared take <file> --page <name> hands a planned or failed component to another page.',
		'A plan reserved a name for a part your batch already built under another name: run harness plan shared add <file> --commit <sha> --alias <reserved name> --page <the page that reserved it>. The add gives that page’s empty reservation back and lists the component with the alias, so the plan marked again resolves the part to it (reuse-existing, no model call). It refuses, in one line and changing nothing, when another page owns the reservation or it already holds a commit. harness plan shared release <file> --page <name> gives back a PLANNED or failed reservation the page made by mistake; it refuses another page’s reservation and an existing component, and says so when there is nothing to release.',
		'A built part the pixel and geometry checks fail on visual rows only is shown to an eye reviewer (--eye-model, default claude-sonnet-5-5:high) that judges the design crop beside the built picture blind, at normal viewing size, without the failed rows: only what it holds REAL fails and is retried; TOO STRICT passes, with the rows kept as tolerated. The slot of a layout is covered alike in both pictures first, and the reviewer is told so: what a slot holds is a stand-in, not the part. Rows a picture cannot settle, or measured at another screen size than the pictures, are never excused.',
		'Re-judge stored evidence bundles by eye only with harness build eye-review <bundles...>: no rebuild, no browser. It prints a table with totals and writes results.json and flips.html. Pass --disputed for Opus or Fable, and --rows to show the reviewer the failed rows.',
		"A part that failed with its coder turns spent keeps its last candidate as a checkpoint (failure.json names it). When the eye review holds the failure too strict, run harness build adopt <item> --part <name> in the build's tree, on the computer that built it: it restores the candidate, runs the part's declared check with the eye tier on a judge fixed there, records the verdict as a tester row and lands a pass, with no coder turn. A continue or a new build never re-tests a kept candidate: a continue skips the part and a new build pays the coder again. Then harness build continue <item> builds what composes it.",
		'Start an offline run with --mock. Save the item ID printed in the JSON receipt.',
		'A part gets one coder turn and at most one Haiku retry, kept over every continue. A part still failed is marked and handed to the tracker item harness.build.json names as failureDoctor, with its design crop, built picture, verdict, brief, contract and diff. Fix the script, then start a new build to run it again.',
		'Read status or continue the item. To exercise an approval in the offline tracker, pass its ID to --mock-review on continue.'
	],
	rules: [
		'The inventory lists committed component contracts and design canvases. A canvas entry alone does not establish design approval.',
		'Offline runs use fixture actors and local receipts. Their reported cost is zero. Only feature runs and runs with --video include a video fixture.',
		'Use --mock or HARNESS_BUILD_MOCK=1 in an isolated environment. Production destinations are refused.',
		'Mock mode first: design, plan and build each take --mock (or HARNESS_BUILD_MOCK=1), print MOCK, and refuse every paid claude, codex or gemini call before it starts, in the command and its children. Mock mode is refused when NODE_ENV, HARNESS_ENVIRONMENT or HARNESS_HUB_ENV is production.',
		'harness plan page <Page> --mock replays the model replies a real plan run recorded (its step-<stage>-<attempt>.json files): the newest committed run under output/build-plans/<Page>, or --replies <run folder>. It writes to .cache/harness/mock-plans, publishes nothing, and stops at a step the recording never made. Pilot tests run with --mock; the one real run per command per pilot runs without it and its committed run is the recording.',
		'Never edit a plan or shared-components.json by hand to bind a part: add the existing component to the list with its alias and mark the plan again.',
		'Rehearse the eye review for free: HARNESS_BUILD_MOCK_EYE=real or too-strict, or eye-review --mock, swaps in a fake reviewer, prints MOCK and calls no model.',
		'A design question a batch would stop on (a colour or variant the shared lists lack, reuse or new, a part with both turns spent, a write with no backend, design against tester) is decided by harness info build-rules, not by asking.'
	],
	antiPatterns: ['Treating fixture tester or video results as evidence from a real build.'],
	exampleCommands: [
		'harness plan page HubListDetailPage',
		'harness plan page HubListDetailPage --shared-only',
		'harness plan page HubDesignsPage --mock',
		'harness plan shared',
		'harness plan shared add packages/hub/src/components/shared-primitives/BrokerStatusList.svelte --commit <sha> --alias BrokerList --page VaultRequestsPage',
		'harness plan shared release packages/hub/src/components/shared-primitives/BrokerList.svelte --page VaultRequestsPage',
		'harness design page HubListDetailPage',
		'harness build page Lists --goal "Review the single list view" --dry-run',
		'harness build component Picker --goal "Add a disabled state" --from picker-demo --mock',
		'harness build continue picker-demo --mock --mock-review picker-demo',
		'harness build status picker-demo --mock --json',
		'harness build eye-review ~/.local/state/harness/build-failures/<item>/<part> --mock too-strict',
		'harness build adopt <item> --part "Group heading"'
	]
};
