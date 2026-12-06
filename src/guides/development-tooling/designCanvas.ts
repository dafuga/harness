// @harness-uid u_l5cohz6zlc
import type { Guide } from './guide.types';

export const designCanvasGuide: Guide = {
	topic: 'design',
	summary:
		'Design canvases: folders of fixed-size HTML artboards under designs/, authored by any agent with harness design and reviewed in pull requests.',
	steps: [
		'Run harness design pages to list unapproved pages (one per user flow, flagging near-duplicates and forbidden pairing names).',
		'Run harness design list, then harness design new <canvas> --title "<title>" if the screens have no canvas yet.',
		'Add each screen and state: harness design add <canvas> <Name> --size desktop|tablet|mobile|WIDTHxHEIGHT --title "<title>" [--from page.html, or - for standard input].',
		'Change one with harness design update <canvas> <Name> [--from page.html] [--title ...] [--order n] [--at x,y|row]. Editing the files by hand is fine too; harness design list <canvas> reports any problem.',
		'Run harness design render <canvas> and look at the PNGs in output/designs/<canvas>/ before calling a design done. Put them in the pull request description.',
		'Commit designs/<canvas>/ and land it in a pull request. The Hub shows a branch’s version at /projects/<id>/designs/<canvas>?branch=<branch>.',
		'To show a plan its screens, push, then run harness design attach <canvas> --item <tracker id> --stage detail|design [--viewer https://<hub>/projects/<id>].',
		'harness design page <Page> draws a page with no approved design unattended: desktop, tablet and phone artboards in light and dark, a self-check, at most 2 fix rounds, then the review. --goal or --from says what the page is; --reference <png> (repeat) gives pictures to draw from; --redraw draws an approved page again from its approved artboards. Try it with --mock first.'
	],
	rules: [
		'An artboard is one self-contained file with <meta name="artboard-size" content="WIDTHxHEIGHT">. Styles are inline; images and fonts are data: URLs.',
		'No script, link, frame, object, form, refresh, event handler or external file: the CLI refuses them, and viewers show artboards in a sandbox that runs nothing and loads nothing.',
		'Support both themes: define colour tokens on :root and override them under :root[data-theme="dark"]. The viewer and render set data-theme.',
		'canvas.json holds the title and the artboards in canvas order, each with file and title, and optional x and y. Unplaced artboards form a row.',
		'Renders are proof, not source: they stay out of Git.',
		'A drawn page passes its self-check only with no harness design list problem, a dark render that differs from the light one, and no finding of a vision review of all six renders against harness info ui-design.',
		'A passing drawing is committed on top of HEAD (which must be pushed) to its own branch design/<canvas>-<commit>, leaving the checkout as it is, attached to the item Review design: <Page> (or --from) and asked as Review the design (<version>)? with Approve and Request changes. A page whose canvas folder is already committed is drawn as <canvas>-redraw.',
		'A drawing that still fails after 2 fix rounds or its model calls opens one item Design self-check failed: <Page> (a repeat only notes it); one that hits its spend cap opens or notes Design spend cap reached: <Page> and raises a Chief of Staff question instead of reviewing.',
		'--budget-usd is the most one page may spend (default 2); every run keeps its pictures, model receipts and cost in output/design-pages/<Page>/run-*/run.json.',
		'--mock draws with a stand-in drawer, vision review, tracker and publisher at USD 0, writes only under output/, and asks no one; HARNESS_BUILD_MOCK_SCENARIO=design-fix, design-fail or design-over-budget rehearses the fix, failure and spend-cap paths.'
	],
	antiPatterns: [
		'Do not describe a screen only in prose when a plan needs its design.',
		'Do not load a CDN stylesheet, web font or remote image into an artboard.'
	],
	contains: [
		'designs/<canvas>/canvas.json',
		'designs/<canvas>/<Name>.html, one artboard per screen or state'
	],
	exampleCommands: [
		'harness design add needs-you Mobile --size mobile --title "Home on iPhone"',
		'harness design page HubRemindersPage --redraw --mock',
		'harness design render needs-you --theme dark'
	]
};
