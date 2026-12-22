<!-- @harness-tier organism -->
<!-- @harness-atoms ../../../../src/components/shared-primitives/atoms -->
<script lang="ts">
	import '$reports/lib/styles/home-scheme.css';
	import '$reports/lib/styles/hub-home/index.css';
	import ComputersPage from '$hub/components/projects-sessions/ComputersPage.svelte';
	import { computersPageExample } from '$hub/components/projects-sessions/ComputersPage.examples';
	import HubPersonalWorkspace from '$reports/components/projects-sessions/hub-home/HubPersonalWorkspace.svelte';
	import { provideHomeCosChat } from '$reports/components/projects-sessions/hub-home/hubHomeChatContext.svelte';
	import type { ProjectPart } from '$reports/lib/projects-sessions/hub-home/ProjectsFactory';
	import { sharedProps } from '../../../../test/components/hub-personal-workspace.fixture';

	provideHomeCosChat();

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
	const explorer: ProjectPart[] = [
		{
			id: 'HomePage',
			title: 'Home',
			category: 'Pages',
			status: 'built',
			summary: 'Hub home page.',
			published: review
		}
	];
	const workspaceView = {
		...sharedProps.view,
		owner: false
	};
</script>

{#snippet liveComputers()}
	<ComputersPage
		computers={computersPageExample.computers}
		summary={computersPageExample.summary}
	/>
{/snippet}

<hx-div class="home-scheme">
	<HubPersonalWorkspace
		{...sharedProps}
		view={workspaceView}
		accountId="fixture"
		accountName="Daniel Fugere"
		initialPage="projects"
		readExplorer={async () => explorer}
		pageOverrides={{ computers: liveComputers }}
	/>
</hx-div>
