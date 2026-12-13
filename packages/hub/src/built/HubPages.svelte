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

	let { page, pathname, route, shell, views }: HubPagesProps = $props();

	const active = $derived(
		page ??
			(pathname !== undefined
				? hubPageForRoute(pathname)
				: route === undefined
					? null
					: hubPageForRoute(route))
	);
	// Fail closed: no supplied bag for the active view, no page. Built
	// pages carry sample defaults; an empty bag must never surface them.
	const ready = $derived(
		active !== null && views?.[active] !== undefined && Object.keys(views[active]).length > 0
			? active
			: null
	);
</script>

<HubPagesShell {...shell ?? {}} pathname={pathname ?? shell?.pathname}>
	{#if ready === 'home'}
		<HubHomePage {...views?.home ?? {}} />
	{:else if ready === 'agents'}
		<HubAgentsPage {...views?.agents ?? {}} />
	{:else if ready === 'needsYouAnswer'}
		<HubNeedsYouAnswerPage {...views?.needsYouAnswer ?? {}} />
	{:else if ready === 'plans'}
		<HubPlansPage {...views?.plans ?? {}} />
	{:else if ready === 'projects'}
		<HubProjectsPage {...views?.projects ?? {}} />
	{:else if ready === 'reminders'}
		<HubRemindersPage {...views?.reminders ?? {}} />
	{:else if ready === 'scheduled'}
		<HubScheduledPage {...views?.scheduled ?? {}} />
	{:else if ready === 'settings'}
		<HubSettingsPage {...views?.settings ?? {}} />
	{:else if ready === 'taskDetail'}
		<HubTaskDetailPage {...views?.taskDetail ?? {}} />
	{:else if ready === 'tasks'}
		<HubTasksPage {...views?.tasks ?? {}} />
	{:else if ready === 'projectDetail'}
		<HubProjectDetailPage {...views?.projectDetail ?? {}} />
	{:else if ready === 'vault'}
		<HubVaultPage {...views?.vault ?? {}} />
	{/if}
</HubPagesShell>
