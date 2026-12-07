// @harness-uid u_aownyn25pz
/** Styles -> Colors: each choice, its one base variable, its treatments and its readers. The light
   values are the one shared palette of the approved page designs; a name the designs added has
   no design-approved dark value and forwards to an existing dark choice. */
export const appStyleColorRolesConfig = [
	{
		name: 'Primary',
		use: 'the main action of a view, the current selection and checked controls. In light the base stays readable as app text and rings and carries -contrast text; -fill holds the bright board yellow that carries dark text, and -ink or accent writes primary text on paper. A quieter action is a -soft fill with a -line border and -ink text; -line-strong is the solid gold line the boards draw around a primary button, and stays the see-through -line in dark; chip-rec marks a recommended choice.',
		where:
			'Primary actions, the current navigation item and tab, checked switches, focused fields, the brand mark, selected map nodes and Desktop focus rings.',
		base: '--hx-color-primary',
		tokens: [
			'--hx-color-primary-fill',
			'--hx-color-primary-soft',
			'--hx-color-primary-line',
			'--hx-color-primary-line-strong',
			'--hx-color-primary-ink',
			'--hx-color-primary-tint',
			'--hx-color-primary-wash',
			'--hx-color-primary-light',
			'--hx-color-primary-contrast',
			'--hx-color-direct',
			'--hx-color-accent',
			'--hx-color-on-accent',
			'--hx-color-chip-rec',
			'--hx-color-chip-rec-text'
		]
	},
	{
		name: 'Secondary',
		use: 'supporting controls beside the main action: the outline around a plain label.',
		where:
			'Outlines of Desktop and Hub buttons, outline links, inputs, selects and textareas, and of the Reports search field and switch track.',
		base: '--hx-color-secondary'
	},
	{
		name: 'Tertiary',
		use: 'a contrasting accent that marks where keyboard focus is. In light the base stays readable as a ring on paper; -fill holds the bright board blue that carries dark text.',
		where: 'The Reports keyboard focus ring.',
		base: '--hx-color-tertiary',
		tokens: ['--hx-color-tertiary-fill']
	},
	{
		name: 'Success',
		use: 'passed checks and completed proof; chip-run with its -text marks running work in the Hub designs.',
		where: 'Passed badges and verdicts, proof and provider rules, finished deployment steps.',
		base: '--hx-color-success',
		tokens: [
			'--hx-color-success-soft',
			'--hx-color-success-line',
			'--hx-color-success-ink',
			'--hx-color-added',
			'--hx-color-chip-run',
			'--hx-color-chip-run-text'
		]
	},
	{
		name: 'Warning',
		use: 'blocked, unproven or interrupted work that needs attention but has not failed. In light the base stays readable as text; -fill holds the bright board amber that carries dark text, and -ink writes warning text on chips. -line-strong is the solid amber outline of an outlined badge such as Rechecking, and stays the see-through -line in dark. -surface and -border paint a solid warning banner and its border; -text highlights health warning reasons on a card.',
		where: 'Blocked badges, unproven notices, audio and replay warnings, project activity.',
		base: '--hx-color-warning',
		tokens: [
			'--hx-color-warning-fill',
			'--hx-color-warning-soft',
			'--hx-color-warning-surface',
			'--hx-color-warning-line',
			'--hx-color-warning-line-strong',
			'--hx-color-warning-border',
			'--hx-color-warning-ink',
			'--hx-color-warning-text'
		]
	},
	{
		name: 'Error',
		use: 'failed checks, errors and broken states that stopped the work. The error-fill treatment highlights danger badges and carries on-error text; chip-need with its -text (and -text for soft need-chip ink in dark) marks work that needs the person.',
		where: 'Failed badges and verdicts, error messages and notices, failed deployment steps.',
		base: '--hx-color-error',
		tokens: [
			'--hx-color-error-fill',
			'--hx-color-error-soft',
			'--hx-color-error-line',
			'--hx-color-error-ink',
			'--hx-color-error-text',
			'--hx-color-removed',
			'--hx-color-on-error',
			'--hx-color-chip-need',
			'--hx-color-chip-need-text'
		]
	},
	{
		name: 'Info',
		use: 'running work and informative highlights; never an action fill.',
		where: 'Running badges, numeric config values, proof links and deployment targets.',
		base: '--hx-color-info',
		tokens: [
			'--hx-color-info-soft',
			'--hx-color-info-line',
			'--hx-color-info-ink',
			'--hx-color-indirect'
		]
	},
	{
		name: 'Background',
		use: 'the page under everything; its treatments shade what sits behind dialogs and shadows.',
		where: 'The page of every app, the Desktop and Hub top bar, and code and media wells.',
		base: '--hx-color-background',
		tokens: [
			'--hx-color-scrim',
			'--hx-color-scrim-strong',
			'--hx-color-shadow',
			'--hx-color-shadow-ring'
		]
	},
	{
		name: 'Surface',
		use: 'panels, dialogs and bars on the background; raised layers and row states sit on it. A card or control inside a panel is the brighter -card fill with a -card-line edge. control fills a field, option with its -line is a choice row, and ask with its -line and -head is a question card.',
		where: 'The Reports navigation bar, cards, notices and search field, and Hub cards.',
		base: '--hx-color-surface',
		tokens: [
			'--hx-color-surface-raised',
			'--hx-color-surface-card',
			'--hx-color-surface-card-line',
			'--hx-color-control',
			'--hx-color-option',
			'--hx-color-option-line',
			'--hx-color-ask',
			'--hx-color-ask-line',
			'--hx-color-ask-head',
			'--hx-color-hover',
			'--hx-color-selected'
		]
	},
	{
		name: 'Neutral chip',
		use: 'counts and quiet chips that carry no status; its -text is the label on it, text-paused labels a paused chip or row, and badge-slate is a count badge that carries on-accent text.',
		where: 'Count badges, paused chips and paused rows of the approved Hub designs.',
		base: '--hx-color-chip-grey',
		tokens: ['--hx-color-chip-grey-text', '--hx-color-text-paused', '--hx-color-badge-slate']
	},
	{
		name: 'Text',
		use: 'headings, values and key labels; quieter levels rank body copy, then captions. -dialog is the text the approved Hub dialog and drawer designs draw.',
		where: 'The default text of Reports, Desktop and Hub, and the current breadcrumb.',
		base: '--hx-color-text',
		tokens: ['--hx-color-text-supporting', '--hx-color-text-muted', '--hx-color-text-dialog']
	},
	{
		name: 'Border',
		use: 'dividers and panel edges; separate layers with lines, not new shades.',
		where: 'Navigation and top bar edges, cards, tables and the rules inside Styles cards.',
		base: '--hx-color-border',
		tokens: ['--hx-color-border-strong']
	}
] as const;
