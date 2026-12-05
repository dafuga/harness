import { examples as headerExamples } from '../PageHeader.svelte';

export const HubNewProjectDialog = {
	...headerExamples.HubNewProjectDialog,
	variant: 'hubNewProjectDialog' as const
};
