// @harness-uid u_l5cohz6zlc
import type { Guide } from './guide.types';

export const designCanvasGuide: Guide = {
	topic: 'design',
	summary:
		'Design canvases: folders of fixed-size HTML artboards under designs/, authored by any agent with harness design and reviewed in pull requests.',
	steps: [
		'Read designs/_kit/README.md and reuse designs/_kit/tokens.css and chrome.html instead of searching old attempts.',
		'Run harness design list, then harness design new <canvas> --title "<title>" if the screens have no canvas yet.',
		'Write each generator file once (fewer, fuller edits), then add screens with harness design add <canvas> <Name> --size desktop|tablet|mobile|WIDTHxHEIGHT --title "<title>" [--from page.html, or - for standard input].',
		'Run harness design render <canvas>, group PNGs with bun designs/_kit/montage.ts <canvas>, inspect the montages, and apply one fix pass before calling a design done.',
		'Deliver in one command: write flag question/options/summary JSON to a file and run harness design deliver <canvas> --item <tracker id> --flag-file <path> (renders, commits, pushes, opens PR, attaches canvas, lands, and flags).'
	],
	rules: [
		'An artboard is one self-contained file with <meta name="artboard-size" content="WIDTHxHEIGHT">. Styles are inline; images and fonts are data: URLs.',
		'No script, link, frame, object, form, refresh, event handler or external file: the CLI refuses them, and viewers show artboards in a sandbox that runs nothing and loads nothing.',
		'Support both themes: define colour tokens on :root and override them under :root[data-theme="dark"]. The viewer and render set data-theme.',
		'canvas.json holds the title and the artboards in canvas order, each with file and title, and optional x and y. Unplaced artboards form a row.',
		'Renders are proof, not source: they stay out of Git.'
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
		'harness design render needs-you --theme dark'
	]
};
