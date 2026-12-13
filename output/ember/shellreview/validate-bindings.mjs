// Validate a HubPagesShell.svelte source against authoritative ui-wiring.json
// bindings plus the brief rules (plain route anchors, exact data-action/data-field,
// no hash routes, no nav callbacks, no hard-coded field defaults, children snippet).
// Usage: node validate-bindings.mjs <path-to-svelte>
import { readFileSync } from 'node:fs';
import { compile } from 'svelte/compiler';

const target = process.argv[2];
if (!target) {
	console.error('usage: node validate-bindings.mjs <path-to-svelte>');
	process.exit(2);
}
const wiring = JSON.parse(readFileSync('output/ember/HubPagesShell-2/ui-wiring.json', 'utf8'));
const src = readFileSync(target, 'utf8');
const failures = [];
const check = (ok, label) => {
	console.log(`${ok ? 'PASS' : 'FAIL'} ${label}`);
	if (!ok) failures.push(label);
};
const count = (needle) => src.split(needle).length - 1;
const idOf = (selector) => selector.match(/#([\w-]+)/)?.[1];
// Opening tag carrying a given id, e.g. <a id="nav-home" ...>
const tagWithId = (id) => src.match(new RegExp(`<(\\w+)[^>]*id="${id}"[^>]*>`))?.[0] ?? '';

// Svelte compile
try {
	const out = compile(src, { filename: 'HubPagesShell.svelte' });
	check(typeof out.js?.code === 'string' && out.js.code.length > 0, 'svelte compile');
	for (const w of out.warnings ?? []) console.log(`WARN ${w.code}: ${w.message}`);
} catch (e) {
	check(false, `svelte compile (${e.message})`);
}

for (const b of wiring.bindings) {
	if (b.kind === 'route') {
		const id = idOf(b.selector);
		const tag = tagWithId(id);
		check(tag.startsWith('<a'), `route ${b.prop}: <a> anchor (${tag.slice(0, 60)}...)`);
		check(tag.includes(`href="${b.route}"`), `route ${b.prop}: href=${b.route}`);
		check(!tag.includes('onclick'), `route ${b.prop}: no onclick callback`);
		check(!tag.includes('data-action'), `route ${b.prop}: no data-action`);
		check(!new RegExp(`\\b${b.prop}\\?:`).test(src), `route ${b.prop}: no callback prop in Props`);
	} else if (b.kind === 'action') {
		check(count(`data-action="${b.prop}"`) === 1, `action ${b.prop}: exactly one data-action="${b.prop}"`);
		check(src.includes(`onclick={${b.prop}}`), `action ${b.prop}: onclick={${b.prop}}`);
		check(tagWithId(idOf(b.selector)).length > 0, `action ${b.prop}: id ${idOf(b.selector)} present`);
	} else if (b.kind === 'field') {
		check(count(`data-field="${b.prop}"`) === 1, `field ${b.prop}: exactly one data-field="${b.prop}"`);
		check(!new RegExp(`${b.prop}\\s*=\\s*'`).test(src), `field ${b.prop}: no hard-coded default`);
	}
}
check(/class="avatar"[^>]*data-field="accountIdentityNameAvatar"/.test(src), 'field avatar: span.avatar carries data-field');
check(src.includes('{accountIdentityNameAvatar}'), 'field avatar: renders {accountIdentityNameAvatar}');
check(/<div[^>]*class="scope"[^>]*data-field="activeScopeWorkPersonal"/.test(src), 'field scope: div.scope carries data-field');
check(count('activeScopeWorkPersonal') >= 3, 'field scope: aria-pressed derived from prop (2 buttons + destructure)');
check(!/href="#/.test(src), 'global: no hash routes');
check(src.includes('{@render children?.()}'), 'global: children snippet rendered');
const tabbar = src.slice(src.indexOf('class="tabbar"'));
for (const href of ['/home', '/tasks', '/reminders', '/agents']) {
	check(tabbar.includes(`href="${href}"`), `phone tabbar: anchor href=${href}`);
}
check(tabbar.includes('data-action="morePhone"'), 'phone tabbar: More data-action="morePhone"');

console.log(failures.length ? `RESULT FAIL (${failures.length})` : 'RESULT PASS all bindings');
process.exit(failures.length ? 1 : 0);
