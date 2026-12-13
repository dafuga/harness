<script lang="ts">
	import HubPagesShell from './components/HubPagesShell.svelte';
	import HubAgentsPage from './pages/HubAgentsPage.svelte';
	import HubHomePage from './pages/HubHomePage.svelte';
	import HubNeedsYouAnswerPage from './pages/HubNeedsYouAnswerPage.svelte';
	import HubPlansPage from './pages/HubPlansPage.svelte';
	import HubProjectDetailPage from './pages/HubProjectDetailPage.svelte';
	import HubProjectsPage from './pages/HubProjectsPage.svelte';
	import HubRemindersPage from './pages/HubRemindersPage.svelte';
	import HubScheduledPage from './pages/HubScheduledPage.svelte';
	import HubSettingsPage from './pages/HubSettingsPage.svelte';
	import HubTaskDetailPage from './pages/HubTaskDetailPage.svelte';
	import HubTasksPage from './pages/HubTasksPage.svelte';
	import HubVaultPage from './pages/HubVaultPage.svelte';
	import { hubPageForRoute } from './hubPagesRoutes';
	import type { HubPagesProps } from './HubPages.types';

	let { page, route, shell, views }: HubPagesProps = $props();

	const active = $derived(page ?? (route === undefined ? null : hubPageForRoute(route)));
</script>

<HubPagesShell {...shell ?? {}}>
	{#if active === 'home'}
		<HubHomePage {...views?.home ?? {}} />
	{:else if active === 'agents'}
		<HubAgentsPage {...views?.agents ?? {}} />
	{:else if active === 'needsYouAnswer'}
		<HubNeedsYouAnswerPage {...views?.needsYouAnswer ?? {}} />
	{:else if active === 'plans'}
		<HubPlansPage {...views?.plans ?? {}} />
	{:else if active === 'projects'}
		<HubProjectsPage {...views?.projects ?? {}} />
	{:else if active === 'reminders'}
		<HubRemindersPage {...views?.reminders ?? {}} />
	{:else if active === 'scheduled'}
		<HubScheduledPage {...views?.scheduled ?? {}} />
	{:else if active === 'settings'}
		<HubSettingsPage {...views?.settings ?? {}} />
	{:else if active === 'taskDetail'}
		<HubTaskDetailPage {...views?.taskDetail ?? {}} />
	{:else if active === 'tasks'}
		<HubTasksPage {...views?.tasks ?? {}} />
	{:else if active === 'projectDetail'}
		<HubProjectDetailPage {...views?.projectDetail ?? {}} />
	{:else if active === 'vault'}
		<HubVaultPage {...views?.vault ?? {}} />
	{/if}
</HubPagesShell>
