// @harness-uid u_aownyn25pz
import { appStyleColorRolesConfig } from './appStyleColorRolesConfig';

/** Tokens by group, in Styles order: purpose-named choices, then the foundation scales. */
const groupPrefixes = {
	Colors: /^--hx-color-/,
	Typography: /^--hx-(?:font-family-(?:body|heading|code)|type-size-(?:body|heading|caption))$/,
	'Spacing and corners': /^--hx-(?:space-(?:section|control|inline)|radius-(?:control|panel))$/,
	Shadows: /^--hx-shadow-/,
	Motion: /^--hx-motion-/,
	Layering: /^--hx-layer-/,
	Layout: /^--hx-(?:gutter$|nav-|layout-)/,
	'Type scale': /^--hx-type-size-/,
	'Text styles': /^--hx-style-/,
	'Spacing scale': /^--hx-space-/,
	'Borders and corners': /^--hx-(?:border|radius)(?:-|$)/,
	'Effects and opacity': /^--hx-(?:effect|opacity)-/,
	'Responsive breakpoints': /^--hx-breakpoint-/
} as const;

/** App-wide design decisions live in one stylesheet, shared by every renderer. */
export const appStyleTokensConfig = {
	roots: ['packages/reports/src', 'packages/desktop/src', 'packages/hub/src'],
	tokenFile: 'packages/reports/src/lib/styles/app-tokens.css',
	/** The light theme: only catalog colors, reassigned on the root a person switched to light. */
	themeFile: 'packages/reports/src/lib/styles/app-theme-light.css',
	groups: Object.keys(groupPrefixes) as (keyof typeof groupPrefixes)[],
	foundation: 'Type scale', // The first foundation group, listed compactly after the choices.
	/** Legacy CSS aliases stay valid for existing consumers, but are not catalog choices. */
	legacyAliases: /^--hx-(?:bg|gold|muted|font-family-sans)$/,
	groupPrefixes, // A token name no group claims stays unclassified.
	groupDescriptions: {
		Colors:
			'One base variable per purpose, then its treatments: -soft fills behind its text, -line borders that fill, -ink is its colour as text, -contrast and on- are the text on a fill, -wash glows, -tint fills checked controls, and direct, indirect, added and removed paint change-map nodes.',
		Typography: 'The typefaces and sizes to read for body text, headings, code and captions.',
		'Spacing and corners': 'The gaps and corners to read for page sections, controls and panels.',
		Shadows: 'Elevation of popovers to sheets, and the outline, halo and selection rings.',
		Motion: 'Hover, reveal, stagger, spinner and pulse durations, and their easing.',
		Layering: 'Stacking order of raised content, dropdowns, sticky bars, popovers and overlays.',
		Layout: 'Page gutters, navigation gaps, and clearances for bars, dialogs and zoomed views.',
		'Type scale': 'Every font size the typography choices draw from.',
		'Text styles': 'Weights, styles, leading, tracking, numerals and whole font shorthands.',
		'Spacing scale': 'Every padding, margin and gap length, named by its size in pixels.',
		'Borders and corners': 'Border widths and the corner radii the corner choices draw from.',
		'Effects and opacity': 'Blur and hover treatments, and the translucency of quieter content.',
		'Responsive breakpoints': 'Reference widths, repeated literally by media queries.'
	},
	/** Each choice: its purpose, its one base variable, its readers. Treatments never add a base. */
	roles: {
		Colors: appStyleColorRolesConfig,
		Typography: [
			{
				name: 'Body text',
				base: '--hx-font-family-body',
				where: 'Reports .hx-shell and the Desktop, iOS and Hub root, so all text that inherits.'
			},
			{
				name: 'Headings',
				base: '--hx-font-family-heading',
				where: 'Desktop and Hub h1 to h3 and the Styles headings; it follows the body typeface.'
			},
			{
				name: 'Code',
				base: '--hx-font-family-code',
				where: 'Code, hashes, paths and recorded values in every app, and .hx-mono text.'
			},
			{
				name: 'Body size',
				base: '--hx-type-size-body',
				where: 'Reports .hx-shell and the Desktop and Hub body, so all text that inherits.'
			},
			{
				name: 'Heading size',
				base: '--hx-type-size-heading',
				where: 'Desktop and Hub h2 section headings, and the Styles group headings.'
			},
			{
				name: 'Caption size',
				base: '--hx-type-size-caption',
				where: 'Desktop and Hub small and .muted text, and the kicker and values on Styles.'
			}
		],
		'Spacing and corners': [
			{
				name: 'Section spacing',
				base: '--hx-space-section',
				where: 'The gap between the sections of the Styles page.'
			},
			{
				name: 'Control padding',
				base: '--hx-space-control',
				where: 'Inline padding of Desktop and Hub controls and of the Reports search field.'
			},
			{
				name: 'Inline gap',
				base: '--hx-space-inline',
				where: 'Desktop and Hub rows, and the Reports brand, search field and switch.'
			},
			{
				name: 'Control corners',
				base: '--hx-radius-control',
				where: 'Desktop and Hub buttons, outline links, inputs, selects and textareas.'
			},
			{
				name: 'Panel corners',
				base: '--hx-radius-panel',
				where: 'Reports .hx-card panels and the Styles cards.'
			}
		]
	},
	/** Where a token of a role group that no role lists is shown, so it never goes missing. */
	unassigned: { name: 'Unassigned', use: 'nothing until a role above lists it.' },
	designProperties:
		/^(?:color|background(?:-.+)?|border(?:-.+)?|outline(?:-.+)?|fill|stroke|font(?:-.+)?|line-height|letter-spacing|text-shadow|box-shadow|filter|backdrop-filter|accent-color|caret-color|scrollbar-color|text-decoration(?:-.+)?|border-spacing|padding(?:-.+)?|margin(?:-.+)?|(?:row-|column-)?gap|opacity|z-index|transition(?:-.+)?|animation(?:-.+)?)$/,
	typographyProperties: /^(?:font(?:-.+)?|line-height|letter-spacing)$/
} as const;
