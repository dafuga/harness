// @harness-uid u_laftdpmrbz
import type { Snippet } from 'svelte';
import * as fixture from './ExampleActions.svelte';

// Plain TypeScript sees only the default export of a Svelte module.
export const {
	exampleActions,
	inviteActions,
	addLoginActions,
	reviewActions,
	planDetailActions,
	computerDetailActions,
	newProjectActions,
	viewerActions,
	vaultImportActions
} = fixture as typeof fixture & {
	exampleActions: Snippet;
	inviteActions: Snippet;
	addLoginActions: Snippet;
	reviewActions: Snippet;
	planDetailActions: Snippet;
	computerDetailActions: Snippet;
	newProjectActions: Snippet;
	viewerActions: Snippet;
	vaultImportActions: Snippet;
};
