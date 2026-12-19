// Offline only. Run with a trusted materialized Hub release, never a submitted design.
import { execFileSync } from 'node:child_process';
import { readFileSync, mkdirSync, writeFileSync, realpathSync } from 'node:fs';
import { join } from 'node:path';
import { build, type Plugin } from 'esbuild';
import postcss from 'postcss';
import { compile } from 'svelte/compiler';

const [checkout, pin] = process.argv.slice(2);
if (!checkout || !/^[a-f0-9]{40}$/.test(pin))
	throw Error('Supply a trusted staged Hub build directory and its full Git revision.');
const root = realpathSync(checkout);
if (execFileSync('git', ['rev-parse', 'HEAD'], { cwd: root, encoding: 'utf8' }).trim() !== pin)
	throw Error('Wrong Hub revision');
const read = (file: string) => readFileSync(join(root, file), 'utf8');
const styles = 'packages/reports/src/lib/styles/';
const tokens = ['app-tokens', 'app-theme-light'].map((n) => read(styles + n + '.css')).join('\n');
const css = new Map<string, string>();
const components: Plugin = {
	name: 'hub-snapshot',
	setup(api) {
		api.onLoad({ filter: /\.svelte$/ }, ({ path }) => {
			const source = readFileSync(path, 'utf8');
			const result = compile(source, { filename: path, generate: 'server', css: 'external' });
			if (result.css) css.set(path, result.css.code);
			return { contents: result.js.code, loader: 'js' };
		});
	}
};

const entry = `
import {render} from 'svelte/server';
import {createRawSnippet} from 'svelte';
import Shell from './packages/hub/src/built/components/shell/HubAppShell.svelte';
import Home, {example as home} from './packages/hub/src/built/pages/HubHomePage.svelte';
import Tasks, {example as tasks} from './packages/hub/src/built/pages/HubTasksDuetPage.svelte';
import Feedback from './packages/hub/src/built/components/feedback/FeedbackWidget.svelte';
export function frame(page){
 const content = page === 'home'
  ? render(Home, {props: home})
  : render(Tasks, {props: {...tasks, selectedId: tasks.tasks[0].id, tasks: [
     {...tasks.tasks[0], id:'draft', title:'DRAFT_SLOT'}, ...tasks.tasks
    ]}});
 const children = createRawSnippet(()=>({render:()=>content.body}));
 return render(Shell,{props:{activeNav:page,children}}).body +
  render(Feedback,{props:{sampleMode:true}}).body;
}`;
const result = await build({
	stdin: { contents: entry, resolveDir: root },
	bundle: true,
	write: false,
	platform: 'node',
	format: 'esm',
	plugins: [components]
});
const { frame }: { frame(page: string): string } = await import(
	'data:text/javascript;base64,' + Buffer.from(result.outputFiles[0].contents).toString('base64')
);

function snapshot(page: string) {
	// Keep the reader's legacy hooks on the current account, Agents and feedback controls.
	const html = frame(page)
		.replace(/<!--[\s\S]*?-->/g, '')
		.replace('href="/agents"', 'id="chief-btn"')
		.replace(/\s+href="[^"]*"/g, '')
		// Preserve the composer layout without permitting forms in static artboards.
		.replace(/<(\/?)form\b/g, '<$1div')
		.replace('<span class="hub-mobile-pill ', '<span id="account-btn" class="hub-mobile-pill ')
		.replace(
			'<button type="button" class="hx-feedback-trigger ',
			'<button id="fb-trigger" type="button" class="hx-feedback-trigger '
		);
	const slot =
		page === 'home'
			? /(?=<span id="account-btn")/
			: /<article\b[^>]*>(?:(?!<\/article>)[\s\S])*?DRAFT_SLOT[\s\S]*?<\/article>/;
	if (
		!slot.test(html) ||
		!['account-btn', 'chief-btn', 'fb-trigger'].every((id) => html.includes('id="' + id + '"'))
	)
		throw Error('Hub layout changed: ' + page);
	return html.replace(slot, '<!-- COMPONENT -->');
}
// The shell normally hides the account header on desktop. Keep the design slot visible.
// Static frames cannot toggle the Duet split or dock the widget on resize.
const layout = `
#fb-trigger { position:fixed; right:var(--hx-space-24); bottom:var(--hx-space-16); z-index:var(--hx-layer-popover) }
@media (max-width:899px) {
 #fb-trigger { bottom:calc(var(--hx-space-64) + var(--hx-space-24)) }
 .hub-shell .duet-tasks-shell.desktop-split { grid-template-columns:minmax(0,1fr) }
 .hub-shell .duet-detail { display:none }
}
@media (min-width:900px) {
 .hub-shell .hub-shell-main { grid-template-rows:auto minmax(0,1fr) }
 .hub-shell .hub-mobile-top {
  display:flex;
  align-items:center;
  justify-content:flex-end;
  gap:var(--hx-space-12);
  padding:var(--hx-space-12)
 }
 .hub-shell .hub-mobile-icon, .hub-shell .hub-mobile-title { display:none }
}`;
const ordered = [...css.keys()].sort().map((key) => css.get(key));
const sheet = [...ordered, layout].join('\n');
function sanitizedStyles(source: string) {
	const rules = postcss.parse(source);
	rules.walkComments((comment) => {
		comment.remove();
	});
	const result = rules.toString();
	if (/https?:|url\s*\(|@import|\/Users\/|\/private\//i.test(result))
		throw Error('Unexpected external reference in snapshot');
	return result;
}
const dir = process.env.HARNESS_HUB_DESIGN_DIR ?? '.cache/harness/hub-design';
mkdirSync(dir, { recursive: true });
for (const page of ['home', 'tasks']) {
	const data = {
		revision: pin,
		frame: snapshot(page),
		tokens: sanitizedStyles(tokens),
		css: sanitizedStyles(sheet)
	};
	writeFileSync(join(dir, page + '.json'), JSON.stringify(data));
	console.log('MOCK', page, pin, dir);
}
