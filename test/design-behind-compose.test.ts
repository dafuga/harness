import { expect, test } from 'vitest';
import {
	composeBehind,
	prefixedClasses,
	scopedCss
} from '../src/commands/development-tooling/build-command/designBehindCompose';

test('the styles of the page behind a dialog are held to its layer and its classes renamed', () => {
	const css = scopedCss(
		'/* tokens { } */@charset "utf-8";:root{--paper:#eee}:root[data-theme="dark"]{--paper:#111}' +
			'html, body{margin:0}body.wide > .app,.card:is(.a,.b){gap:1.5rem}*{box-sizing:border-box}' +
			'@media (max-width:600px){.card h2{font-size:.9em}}@keyframes spin{from{opacity:0}50%,to{opacity:1}}'
	);
	expect(css).toBe(
		'[data-behind]{--paper:#eee}:root[data-theme="dark"] [data-behind]{--paper:#111}' +
			'[data-behind],[data-behind]{margin:0}' +
			'[data-behind].bh-wide > .bh-app,[data-behind] .bh-card:is(.bh-a,.bh-b){gap:1.5rem}' +
			'[data-behind] *{box-sizing:border-box}' +
			'@media (max-width:600px){[data-behind] .bh-card h2{font-size:.9em}}' +
			'@keyframes spin{from{opacity:0}50%,to{opacity:1}}'
	);
	expect(prefixedClasses('<p class="card  is-active">a</p><svg class=\'ico\'></svg>')).toBe(
		'<p class="bh-card bh-is-active">a</p><svg class=\'bh-ico\'></svg>'
	);
});

test('an approved design is laid behind a drawn dialog under a scrim, the dialog kept as drawn', () => {
	const page =
		'<!doctype html><html><head><meta name="artboard-size" content="1440x960">' +
		'<style>body{margin:0}.card{color:red}</style></head>' +
		'<body><main class="card">Tasks $1</main></body></html>';
	const dialog =
		'<html><head><style>.card{position:fixed}</style></head>' +
		'<body class="x"><div class="card">Raise limit</div></body></html>';
	const whole = composeBehind(dialog, page, 'HubTasksPage */');
	expect(whole).toContain('<style>.card{position:fixed}\n/* The approved design of HubTasksPage ,');
	expect(whole).toContain(
		'[data-behind]{margin:0}[data-behind] .bh-card{color:red}\nbody{isolation'
	);
	expect(whole).toContain(
		'<body class="x"><div data-behind aria-hidden="true"><main class="bh-card">Tasks $1</main>' +
			'</div><div data-scrim></div><div class="card">Raise limit</div></body>'
	);
	// A dialog drawn without a style element still gets the layer's styles.
	expect(composeBehind('<body><p>Hi</p></body>', page, 'P')).toMatch(
		/^<style>[\s\S]*data-scrim[\s\S]*<\/style><body><div data-behind/
	);
});
