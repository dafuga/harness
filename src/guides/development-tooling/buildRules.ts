// @harness-uid u_jblqm64oc6
import type { Guide } from './guide.types';

/** A colour, badge or variant the design draws that the shared lists do not hold. */
const colourRules = [
	'Colours 1. A colour the palette gate refuses is never rounded to the nearest token and never written as a hex in a component. The gate already accepts a same-role token within its reach and a token’s value in the other theme, so a refused colour has no name yet.',
	'Colours 2. A refused colour the approved artboard really draws gets a named token, not a question. Send the hex, the part and its use (fill, text or border) to the colours list owner, who is the integration owner; the owner names it and merges it the same day. Daniel is asked only for a new role, a meaning no role has; a new treatment of an existing role is routine.',
	'Colours 3. Name a token by meaning and treatment, never by page, component or hue: --hx-color-<role>-<treatment>. The role is what the element says: blocked or needs attention is warning, failed or destructive is error, done is success, a neutral notice is info, the main action is primary. The treatment is fill (solid ground under contrasting text), soft (tinted ground), line (see-through border), line-strong (solid border) or ink (text on a chip). --hx-color-warning-line-strong is right; --hx-color-rechecking-border and --hx-color-amber-2 are wrong.',
	'Colours 4. A new token never changes the value of an existing one. It has a value in both themes (the theme the design does not draw keeps the nearest sibling of the same role) and is listed under its role in the Styles colours list in the same commit.',
	'Colours 5. A hex that is on no approved artboard is a crop or plan reading fault: it gets no token. Report it as a plan fault and build the other parts.'
];

/** The shared component exists but the design draws it differently. */
const variantRules = [
	'Variants 1. A badge, chip, button, input or frame drawn differently from the shared one is a variant of it when the job and the anatomy are the same (the same children in the same order) and the difference is colour, border, padding, size or one optional piece such as a count, a leading icon or a dot. One additive prop on the canonical component, its default look unchanged, earlier pages judged again. No second component.',
	'Variants 2. Name the prop for the axis and the value for the meaning: tone for a colour meaning (info, alert, danger), variant for a shape or treatment (filled, outlined), density or size for spacing, a named prop or slot for an optional piece (count, leading). Never a page name, never one boolean per page (isVault), never a value that restates a pixel (pad22).',
	'Variants 3. The batch decides that a variant is needed and proposes the prop and value. The owner page of the component in the shared list makes the one additive edit; when that page has no live session the integration owner assigns it. Two pages that need the same variant get one variant: read the open requests on the integration item first.',
	'Variants 4. Layout parts (sidebar, top bar, page header, dialog frame, tab bar) take what differs per page as data through the extend tool and the split recipe, never as branches in the component. A leaf that needs a fourth prop only one page sets, or passes the file limit, is split the same way or is a new component (Reuse 4).'
];

/** Reuse an existing shared component, add a new shared one, or keep it page-specific. */
const reuseRules = [
	'Reuse 1. The plan decides reuse and the build follows its marks. A batch never binds a part by editing a plan or the shared list by hand, never copies a shared file into a page and never rebuilds a layout part.',
	'Reuse 2. The same pixels under another name are one component: reuse it through an alias (harness plan shared add --alias). Two parts with one crop are one part.',
	'Reuse 3. The same job and anatomy with a different look is reuse with a variant (Variants 1).',
	'Reuse 4. Another anatomy (other children, another order, a second interactive control) or another job is a new component. It is new-shared when a second approved design draws it or its name is general (a button, input, badge, row or card); otherwise it is page-specific and lives under its page. A page-specific part moves to shared, keeping its id, when a second page needs it.',
	'Reuse 5. When variant and new are both arguable, count what the differs verdict lists: differing style rows on the crop root are a variant, one differing child is an optional piece, two or more differing children are a new component.',
	'Reuse 6. A candidate that passes the pictures but drops a callback, a prop or an accessible name an existing user needs is refused. The behaviour of existing users outranks pixels.',
	'Reuse 7. A shared part that fails and belongs to another page is not yours to rebuild: send its owner the measured difference and continue. The same component is never built twice across pages.'
];

/** A part that used its coder turn and its one Haiku retry. */
const spentRules = [
	'Spent 1. A part gets one coder turn and one Haiku retry. Never a third turn on the same brief, never a fix written by hand, never a dearer coder unless the integration owner says so.',
	'Spent 2. Read the last verdict and name its kind before anything else, in the order of Spent 3 to Spent 7. The first kind that fits decides. A build does this itself when it ends and takes the action: read part.sorted in its receipt before doing it again by hand.',
	'Spent 3. Tester or host fault: a black or unstyled picture, a missing stylesheet or .svelte-kit, a decoder error, a look not judged, zero tester stages, or a width that differs only by the host font. Fix the environment and judge the kept candidate again (harness build adopt, or harness build eye-review on the bundle). It costs no coder turn and is reported as a tester fault, not a failed part.',
	'Spent 4. Visual rows only (1 or 2 px, a stroke, antialiasing, text weight): rejudge by eye, with --disputed when the session and the first reviewer disagree. Too strict: adopt the candidate. Real: go on to the next kind.',
	'Spent 5. Contract fault: the brief contradicts the crop, the plan text contradicts the picture, a row asks for what the style rules forbid, or the part was given the rows of another part. The contract writer is fixed for that kind of part, the contract is written again and one Haiku rebuild runs in a fresh build. The batch names the kind and sends the evidence; it does not edit a contract by hand.',
	'Spent 6. Too much in one part: the two turns failed on different rows, or the crop holds more than one kind of control, or a repeated group together with its frame. Split it at the plan into children and a parent that composes them, then build the children.',
	'Spent 7. The same real rows failed twice on a sound contract: escalate. The build hands it to the failure doctor with the kind it named; continue.',
	'Spent 8. A part that failed after 0 coder turns was never coded. It is a reuse question (differs: Reuse and Variants), a plan fault or a host fault, never a coder failure, and it leaves its retry unused.'
];

/** A page whose actions write, while no backend exists or backend code is on hold. */
const writeRules = [
	'Writes 1. A component never reaches a backend. An action leaves it through a callback prop (onapprove, ondeny, onsubmit) and data enters through props, so a missing backend blocks no part and no section.',
	'Writes 2. The page names each write as a contract before any code: responsibility, inputs, outputs, errors, and the pending, done and failed states the design draws. An existing registered unit that does the job is reused.',
	'Writes 3. While backend code is on hold or the backend does not exist, the page binds the action to a stub of exactly that contract. The stub returns the declared not-connected error of the contract and never a success. The control looks as designed; the page shows the error the way the design shows a failed action, and shows nothing more when the design draws none.',
	'Writes 4. Success and failure fixtures come from mock mode only, with the MOCK badge. A stub or a mock is never proof of a live path: report the page as built with its writes not connected.',
	'Writes 5. A batch never invents an endpoint, a table, a route or a stored field to make a page work. It lists each stubbed contract on its item ("write not connected: <contract>") for the backend work to pick up.'
];

/** Two sources disagree about how a part should look. */
const tieRules = [
	'Ties 1. Design wins: the approved picture over the existing component, over the words of the plan, over a tester percentage. A design is never bent to fit code and a component is never forced onto a design it does not match.',
	'Ties 2. Design wins on look only. It never overrides behaviour (callbacks, accessible names), token-only styling, file and function limits, or tests. The design decides a value and the style rules decide its form: a size, weight, radius or colour with no token gets a token by Colours 2 to 4, not a literal.',
	'Ties 3. Compare like with like: both pictures from the computer that drew the plan, in the same font. A width or weight that differs only under another font is the host’s difference. Never change padding, weight or font to reach a number measured in another font.',
	'Ties 4. A tier-1 number opens a question and the eye review settles it: a visual row it holds too strict passes. Render, compose, scaffold, swap and slot rows are never excused. Antialiasing and 1 px of text between computers are no reason for a coder turn.',
	'Ties 5. The words of the plan against the picture: the picture wins, and the row is reported as a plan fault.',
	'Ties 6. Two approved designs that draw one component differently are both right: two variants, not a vote. One design that draws one control two ways with no state to explain it: build the drawing of the artboard the crop comes from, note the choice, and report the design fault without waiting.',
	'Ties 7. Desktop, tablet and phone artboards each rule their own screen size, in light and dark alike.',
	'Ties 8. Ask Daniel only when a choice changes what he approved: a new colour role, a control or text the design does not draw, removing or renaming a shared component, or spending past the budget. Everything else is decided, noted and built.'
];

export const buildRulesGuide: Guide = {
	topic: 'build-rules',
	summary:
		'Decide the design questions a build batch meets without stopping: colours and variants, reuse, spent turns, writes without a backend, tie-breaks.',
	steps: [
		'Find the first rule below that fits, decide by it, write one line on your item ("decided by build-rules <rule>: <choice>; <evidence>") and keep building. Only a rule that says ask waits for an answer.',
		'When two sources disagree, their order is: the approved artboard at its pinned commit, the plan text, the existing shared component, a tester number, taste.',
		'A part that waits never stops its page: build every other part, section and page first. Block the item only when nothing is left to build.',
		'Send the integration owner (failureDoctor in harness.build.json) one message per question with the page, part, crop id, pin commit, measured difference and the choice you made. It is a report of a decision, not a request for one.'
	],
	rules: [
		...colourRules,
		...variantRules,
		...reuseRules,
		...spentRules,
		...writeRules,
		...tieRules
	],
	antiPatterns: [
		'Waiting for a reply to a question a rule here answers.',
		'Rounding a refused colour to the nearest token, or writing its hex in a component.',
		'A second badge, button or frame that differs from the shared one only in colour, border or padding.',
		'A third coder turn or a hand edit on a part that spent both turns.',
		'Reporting a part that failed after 0 coder turns as a coder failure.',
		'A stub that returns success outside mock mode.',
		'Changing padding, weight or font to match a number measured in another computer’s font.'
	],
	exampleCommands: [
		'harness info build-rules',
		'harness info build',
		'harness plan shared',
		'harness build eye-review <bundles...> --disputed',
		'harness build adopt <item> --part "<name>"'
	]
};
