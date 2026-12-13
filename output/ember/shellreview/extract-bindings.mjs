// Programmatic extraction: authoritative bindings from ui-wiring.json
// plus an audit of the prebuild candidate against them. No hand tracing.
import { readFileSync } from 'node:fs';

const wiringPath = 'output/ember/HubPagesShell-2/ui-wiring.json';
const candidatePath = 'output/ember/prebuild/candidates/HubPagesShell.svelte';

const wiring = JSON.parse(readFileSync(wiringPath, 'utf8'));
const bindings = wiring.bindings ?? [];
console.log(`target=${wiring.target} bindings=${bindings.length}`);
for (const b of bindings) {
	console.log(
		`${b.kind.padEnd(6)} prop=${b.prop} selector=${b.selector} route=${b.route ?? ''} port=${b.port}`
	);
}
const routes = bindings.filter((b) => b.kind === 'route');
const actions = bindings.filter((b) => b.kind === 'action');
const fields = bindings.filter((b) => b.kind === 'field');
console.log(`routes=${routes.length} actions=${actions.length} fields=${fields.length}`);

const candidate = readFileSync(candidatePath, 'utf8');
const grab = (re) => [...candidate.matchAll(re)].map((m) => m[0]);
console.log('--- candidate audit ---');
console.log('hrefs:', grab(/href="[^"]*"/g));
console.log('data-action values:', grab(/data-action="[^"]*"/g));
console.log('data-field values:', grab(/data-field="[^"]*"/g));
console.log('onclick props:', grab(/onclick=\{\w+\}/g));
console.log('field defaults:', grab(/accountIdentityNameAvatar = '[^']*'|activeScopeWorkPersonal = '[^']*'/g));
console.log('children render:', grab(/\{@render children[^}]*\}/g));
console.log('ids:', grab(/id="[^"]*"/g));
