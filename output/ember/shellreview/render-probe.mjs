// SSR render probe: compile corrected component for server, render with sample
// props, assert rendered HTML carries every binding. No browser involved.
import { readFileSync, writeFileSync, rmSync } from 'node:fs';
import { compile } from 'svelte/compiler';
import { render } from 'svelte/server';

const srcPath = 'output/ember/shellreview/HubPagesShell.svelte';
const compiledPath = 'output/ember/shellreview/.probe-compiled.mjs';
const { js } = compile(readFileSync(srcPath, 'utf8'), { generate: 'server' });
writeFileSync(compiledPath, js.code);
const { default: HubPagesShell } = await import('./.probe-compiled.mjs');
const noop = () => {};
const { html } = render(HubPagesShell, {
	props: {
		workScope: noop,
		personalScope: noop,
		account: noop,
		chiefOfStaff: noop,
		morePhone: noop,
		accountIdentityNameAvatar: 'DF',
		activeScopeWorkPersonal: 'Personal'
	}
});
rmSync(compiledPath, { force: true });

const failures = [];
const check = (ok, label) => {
	console.log(`${ok ? 'PASS' : 'FAIL'} ${label}`);
	if (!ok) failures.push(label);
};
for (const href of ['/home', '/tasks', '/reminders', '/agents', '/projects', '/scheduled', '/plans', '/settings', '/vault']) {
	check(html.includes(`href="${href}"`), `rendered href=${href}`);
}
check(!html.includes('href="#'), 'rendered: no hash href');
for (const a of ['workScope', 'personalScope', 'account', 'chiefOfStaff', 'morePhone']) {
	check(html.includes(`data-action="${a}"`), `rendered data-action=${a}`);
}
check(html.includes('data-field="accountIdentityNameAvatar"'), 'rendered data-field avatar');
check(html.includes('data-field="activeScopeWorkPersonal"'), 'rendered data-field scope');
check(html.includes('>DF<') || html.includes('>DF'), 'rendered avatar value DF from prop');
check(/id="scope-personal"[^>]*aria-pressed="true"/.test(html), 'rendered Personal aria-pressed=true');
check(/id="scope-work"[^>]*aria-pressed="false"/.test(html), 'rendered Work aria-pressed=false');
check(html.includes('Chief of Staff'), 'rendered chief full label');
check(html.includes('>Chief<'), 'rendered chief short label (phone CSS shows it)');
console.log(failures.length ? `RESULT FAIL (${failures.length})` : 'RESULT PASS rendered bindings');
process.exit(failures.length ? 1 : 0);
