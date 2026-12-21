<!-- @harness-tier organism -->
<script lang="ts">
	import HubPersonalWorkspace from '../../../../src/components/projects-sessions/hub-home/HubPersonalWorkspace.svelte';
	import HubComputersPage, {
		example as computersExample
	} from '$hub/built/pages/HubComputersPage.svelte';
	import type { ProjectPart } from '../../../../src/lib/projects-sessions/hub-home/ProjectsFactory';
	import {
		personal,
		sharedProps,
		view as fixtureView
	} from '../../../../test/components/hub-personal-workspace.fixture';

	const view = {
		...fixtureView,
		plans: [
			{
				id: 'plan-1',
				title: 'Ship the prototype viewer',
				project: 'Harness',
				state: 'in-review' as const,
				updatedAt: '2026-12-19',
				total: 3,
				done: 1,
				steps: []
			}
		]
	};

	const pixel =
		'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8Xw8AAwMCAO+ip1sAAAAASUVORK5CYII=';
	const review = {
		images: [
			{ state: '2026-12-18-built', viewport: 'desktop', sha256: 'b'.repeat(64), bytes: 100 }
		],
		messages: [],
		consumers: [],
		image: async () => pixel
	};
	const part: ProjectPart = {
		id: 'hub.home',
		title: 'Home prototype part',
		category: 'Pages',
		status: 'Ready',
		summary: 'Fixture part that opens the prototype',
		version: 'v001',
		branch: 'main',
		commit: 'a'.repeat(40),
		image: pixel,
		published: review
	};
</script>

{#snippet builtComputers()}
	<HubComputersPage computers={computersExample.computers} readOnly onRefresh={() => {}} />
{/snippet}

<HubPersonalWorkspace
	{view}
	{personal}
	actions={sharedProps.actions}
	open={sharedProps.open}
	send={sharedProps.send}
	receipt={sharedProps.receipt}
	accountId="fixture"
	accountName="Jo Rivera"
	vaultPending={2}
	onOpenVault={() => {}}
	initialPage="projects"
	readExplorer={async () => [part]}
	pageOverrides={{ computers: builtComputers }}
/>
