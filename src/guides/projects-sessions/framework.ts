// @harness-uid u_w27jzutfjo
import type { Guide } from '../development-tooling/guide.types';
import {
	sveltekitProfile,
	supportedFrameworkIds
} from '../../workflows/projects-sessions/frameworkProfiles';

export const frameworkGuide: Guide = {
	topic: 'framework',
	summary: `Active framework profile: ${sveltekitProfile.id} (${sveltekitProfile.name}). Supported stacks: ${supportedFrameworkIds().join(', ')}. Instructions file: ${sveltekitProfile.instructionsFile}.`,
	steps: [
		`Detect the checkout stack with detectFrameworkProfile(root) or requireFrameworkProfile(root); ${sveltekitProfile.id} is currently the only supported stack.`,
		`Scaffold a new ${sveltekitProfile.name} project with ${sveltekitProfile.scaffold.projectTemplateCommand}.`,
		`Read ${sveltekitProfile.instructionsFile} (or run harness info framework) before editing routes, components, load functions or adapters.`,
		'Refuse unsupported stacks with a clear one-line message instead of guessing (Rust is tracked in #1251).'
	],
	contains: [
		`Active profile id: ${sveltekitProfile.id}`,
		`Detection: ${sveltekitProfile.detectionSummary}`,
		`Project template: ${sveltekitProfile.scaffold.projectTemplateCommand} (${sveltekitProfile.scaffold.projectTemplateModule})`,
		`SvelteKit app-only scaffold kinds: ${sveltekitProfile.scaffold.appOnlyKinds.join(', ')}`,
		`Instructions file: ${sveltekitProfile.instructionsFile}`
	],
	rules: [
		...sveltekitProfile.instructionRules,
		'Unsupported checkouts (such as a Cargo.toml-only Rust folder) are refused with a one-line message naming supported stacks and linking Rust ticket #1251 (https://github.com/dafuga/harness/issues/1251).'
	],
	antiPatterns: [
		'Do not guess or silently fall back to SvelteKit when inspecting a checkout of an unsupported stack.',
		'Do not use Svelte 4 syntax (export let, $:, <slot>) in new SvelteKit components.',
		'Do not import secrets or server-only database adapters into client +page.ts or +page.svelte files.'
	],
	exampleCommands: [
		'harness info framework',
		'harness info framework --json',
		'harness new my-app --kind app'
	]
};
