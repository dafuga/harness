<!-- @harness-tier organism -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<script lang="ts">
	import { page } from '$app/state';
	import { onMount, untrack } from 'svelte';
	import generated from 'virtual:harness-views';
	import { views, pageIO } from './HubRootPage.views';
	import {
		loadView,
		pageActions
	} from '../../../../engine/src/lib/development-tooling/pageActions';
	import EmptyMessage from '$reports/components/projects-sessions/hub-home/EmptyMessage.svelte';
	import { browserContext } from '../../utils/development-tooling/browserContext';

	let { id, granted = true }: { id: string; granted?: boolean | null } = $props();
	const { api, session } = browserContext();
	const actor = $derived(session.actor?.id);
	const Generated = $derived(generated[id]);
	const plan = $derived(views.pages[id]!);
	const seed = $derived(page.data.view);
	let values = $derived(granted && seed?.page === id && seed.actor === actor ? seed.data : null);
	let local = $derived({ ...(granted && actor ? plan.local : {}) });
	let readFailed = $state(false);
	const loading = $derived(granted === null || (granted && plan.shell && !values && !readFailed));
	let failure = $state(false);
	let pending = $state(false);
	let ready = $state(false);
	onMount(() => {
		ready = true;
	});

	// A tab opened inside the shell has no server seed. Keep its reads local to this mount.
	$effect(() => {
		const refresh = plan.refresh;
		if (!ready || !actor || !granted || !plan.shell || (refresh && local[refresh.pauseWhile]))
			return;
		let stopped = false;
		let timer: ReturnType<typeof setTimeout>;
		const read = async () => {
			const data = await loadView(id, plan, pageIO(api)).catch(() => null);
			if (stopped) return;
			readFailed = !data;
			values = data;
			if (refresh) timer = setTimeout(read, refresh.seconds * 1000);
		};
		untrack(() => void read());
		return () => {
			stopped = true;
			clearTimeout(timer);
		};
	});

	const events = $derived.by(() => {
		if (!ready || !plan || !values) return {};
		const run = pageActions(id, plan, pageIO(api));
		const current = seed;
		return Object.fromEntries(
			Object.keys(plan.actions).map((name) => [
				name,
				async (event: unknown) => {
					if (pending || !values || seed !== current) return;
					const remote = !('local' in plan.actions[name]!);
					if (remote) pending = true;
					failure = false;
					try {
						const change = await run(name, event, values);
						if (seed !== current || !granted) return;
						if (change.data) values = change.data;
						if (change.local) local = { ...local, ...change.local };
					} catch {
						if (seed === current) failure = true;
					} finally {
						if (remote) pending = false;
					}
				}
			])
		);
	});
</script>

<hx-main
	class={plan.shell ? 'oh-page' : 'oh-page settings generated-view'}
	data-page={id}
	aria-busy={!ready || pending || !!loading}
>
	{#if !plan.shell}<hx-a href="/">Harness Hub</hx-a>{/if}
	{#if Generated && granted && values}
		<Generated vm={{ copy: plan.copy, data: values, local, actions: events }} />
		{#if failure}<EmptyMessage
				kind="error"
				text="Could not confirm this change. Reload to check."
			/>{/if}
	{:else if loading}
		<EmptyMessage kind="loading" text="Loading…" />
	{:else}
		<EmptyMessage kind="error" text="This page is unavailable." />
	{/if}
</hx-main>

<style>
	.oh-page.generated-view {
		margin: 0 auto;
		padding: var(--hx-space-24);
	}
	.generated-view a {
		color: var(--hx-color-primary);
	}
</style>
