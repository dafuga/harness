<!-- @harness-tier organism -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<script lang="ts">
	import type { ViewPermission } from '../../../../engine/src/lib/development-tooling/contracts';
	import { provideEngine } from '@harness/engine/components';
	import { page } from '$app/state';
	import { onMount, onDestroy, setContext, untrack } from 'svelte';
	import { privateBrowserConnectKey } from '$reports/components/projects-sessions/hub-home/PrivateBrowserViewer';
	import type { PrivateBrowserConnect } from '$reports/components/projects-sessions/hub-home/PrivateBrowserViewer.types';
	import generated from 'virtual:harness-views';
	import { views, pageIO } from './HubRootPage.views';
	import {
		canView,
		fieldBindings,
		loadView,
		pageActions
	} from '../../../../engine/src/lib/development-tooling/pageActions';
	import EmptyMessage from '$reports/components/projects-sessions/hub-home/EmptyMessage.svelte';
	import { browserContext } from '../../utils/development-tooling/browserContext';

	let { id, access = true }: { id: string; access?: boolean | null | 'offline' } = $props();
	setContext<PrivateBrowserConnect>(privateBrowserConnectKey, async (target, hooks) => {
		const hub = await import('../../services/networking-security/connectPrivateBrowser');
		return hub.connectPrivateBrowser(target, hooks);
	});
	const { api, session } = browserContext();
	const actor = $derived(session.actor?.id);
	// Transport loss is not a revocation. Retain only an already-open interaction
	// in this mount. An explicit refusal or account change discards it immediately.
	let confirmed = $state<string>();
	$effect.pre(() => {
		if (access !== 'offline') confirmed = access ? actor : undefined;
	});
	const roles = $derived(
		!actor ? null : page.data.viewer?.actor === actor ? page.data.viewer.roles : []
	);
	const seed = $derived(page.data.view);
	const shared = $derived(
		!!actor && seed?.page === id && seed.actor === actor && seed.shared === true
	);
	const permitted = $derived(shared || canView(views.pages[id]!.permission, roles));
	const granted = $derived(
		permitted && (access === 'offline' ? !!actor && actor === confirmed : access)
	);
	const Generated = $derived(generated[id]);
	const plan = $derived(views.pages[id]!);
	const handlers = $derived({ ...plan.actions, ...fieldBindings(plan) });
	let values = $derived(
		granted && seed?.page === id && seed.actor === (actor ?? null) ? seed.data : null
	);
	let local: typeof plan.local = $derived({ ...(granted ? plan.local : {}) });
	const paused = $derived(!!plan.refresh && !!local[plan.refresh.pauseWhile]);
	const visible = $derived(granted && (access !== 'offline' || paused));
	let readFailed = $state(false);
	const loading = $derived(
		permitted && (access === null || (access === true && plan.shell && !values && !readFailed))
	);
	let failure = $state(false);
	let pending = $state(false);
	let ready = $state(false);
	let mounted = true;
	onDestroy(() => {
		mounted = false;
	});

	provideEngine(() => {
		if (!mounted || !granted || !values) return null;
		const current = seed;
		const account = actor;
		const active = () =>
			mounted && current === seed && account === actor && granted && access === true;
		return {
			page: id,
			plan,
			data: values,
			writable: !!actor && ready && !pending && !shared && access === true,
			io: (query, body) => {
				if (!active() || shared) throw Error('Page access changed');
				return pageIO(api)(query, body);
			},
			pending(busy) {
				if (busy) {
					failure = false;
				}
				pending = busy;
			},
			unavailable() {
				if (active()) values = null;
			},
			failed() {
				if (active()) failure = true;
			},
			commit(data) {
				if (active()) values = data;
			}
		};
	});
	onMount(() => {
		ready = true;
	});

	// A tab opened inside the shell has no server seed. Keep its reads local to this mount.
	$effect(() => {
		const refresh = plan.refresh;
		if (!ready || !actor || !permitted || access !== true || !plan.shell || paused) return;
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
		if (!ready || !granted || !plan || !values) return {};
		const run = pageActions(id, plan, pageIO(api));
		const current = seed;
		return Object.fromEntries(
			Object.keys(handlers)
				.filter((name) => 'local' in handlers[name]! || (actor && !shared && access === true))
				.map((name) => [
					name,
					async (event: unknown) => {
						if (pending || !granted || !values || seed !== current) return;
						const remote = !('local' in handlers[name]!);
						if (remote && (shared || !actor || access !== true)) return;
						if (remote) {
							pending = true;
						}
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
	{#if Generated && visible && values}
		<Generated
			vm={{
				copy: plan.copy,
				data: values,
				local,
				actions: events,
				canView: (rule: ViewPermission) => canView(rule, roles)
			}}
		/>
		{#if failure}<EmptyMessage
				kind="error"
				text="Could not confirm this change. Reload to check."
			/>{/if}
	{:else if access === 'offline'}
		<EmptyMessage kind="offline" text="Connection lost. Reconnecting…" />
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
