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
		api.onResolve({ filter: /^\$app\/state$/ }, () => ({ path: 'state', namespace: 'snapshot' }));
		api.onLoad({ filter: /.*/, namespace: 'snapshot' }, () => ({
			contents: 'export const page = {}'
		}));
		api.onLoad({ filter: /\.css$/ }, ({ path }) => {
			css.set(path, readFileSync(path, 'utf8'));
			return { contents: '', loader: 'js' };
		});
		api.onLoad({ filter: /\.svelte$/ }, ({ path }) => {
			const source = readFileSync(path, 'utf8').replace(/<(\/?)hx-/g, '<$1');
			const result = compile(source, { filename: path, generate: 'server', css: 'external' });
			if (result.css) css.set(path, result.css.code);
			return { contents: result.js.code, loader: 'js' };
		});
	}
};

const entry = `
import {render} from 'svelte/server';
import {createRawSnippet} from 'svelte';
import Shell from './packages/reports/src/built/components/HubPagesShell.svelte';
import Home from './packages/reports/src/built/pages/HubHomePage.svelte';
import Tasks from './output/HubTasksPage/HubTasksPage.svelte';
import Feedback from './packages/hub/src/components/projects-sessions/FeedbackWidget.svelte';
const snippet = html => createRawSnippet(()=>({render:()=>html}));
const columns=['todo','progress','blocked','done'].map((column,i)=>({
 column,offset:1,total:1,cards:[{id:column,column,project:'Harness',
 title:['DRAFT_SLOT','Review the weekly summary','Confirm the schedule','Check the mobile layout'][i]}]
}));
const home=render(Home,{props:{overview:{needsYouCount:2,blockedTasksCount:1,activeTasksCount:4,activeAgentsCount:3},computers:[{hostId:'sample',name:'Mac'}]}}).body;
const tasks=render(Tasks,{props:{live:{board:{columns,state:'ready'}}}}).body;
export function frame(page){
 const content=page==='home'?home:tasks;
 return render(Shell,{props:{pathname:'/'+page,accountIdentityNameAvatar:'A',activeScopeWorkPersonal:'work',
 feedbackAction:snippet(render(Feedback,{props:{mock:true}}).body),
 children:snippet('<div class="v7-page-frame">'+content+'</div>')}}).body;
}`;
const result = await build({
	stdin: { contents: entry, resolveDir: root },
	bundle: true,
	write: false,
	platform: 'node',
	format: 'esm',
	plugins: [components]
});
const { frame } = await import(
	'data:text/javascript;base64,' + Buffer.from(result.outputFiles[0].contents).toString('base64')
);

function snapshot(page: string) {
	const html = frame(page)
		.replace(/<!--[\s\S]*?-->/g, '')
		.replace(/\s+href="[^"]*"/g, '');
	const slot =
		page === 'home'
			? /(?=<button id="account-btn")/
			: /<article\b[^>]*>(?:(?!<\/article>)[\s\S])*?DRAFT_SLOT[\s\S]*?<\/article>/;
	if (!slot.test(html) || !html.includes('fb-trigger')) throw Error('Hub layout changed: ' + page);
	return html.replace(slot, '<!-- COMPONENT -->');
}
// Parallel module loads can finish out of order. Preserve base before responsive overrides.
const ordered = [...css.keys()].sort();
const layout = read('packages/hub/src/routes/preview/+layout.svelte');
const wrapper = layout.match(/\.v7-page-frame\s*\{[^}]+\}\s*@media[^}]+\}\s*\}/)?.[0];
if (!wrapper) throw Error('Missing Hub page frame styles');
// The staged heading has private light-only aliases. Bind them to the release palette in dark previews.
const heading =
	':root[data-theme="dark"] .hub-shell [data-part="PageHeading"]{--ink:var(--hx-color-text);--muted:var(--hx-color-text-muted)}';
const sheet = [...ordered.map((key) => css.get(key)), wrapper, heading].join('\n');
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
