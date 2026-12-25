<!-- @harness-tier organism -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<script lang="ts">
	import { onMount, untrack } from 'svelte';
	import generated from 'virtual:harness-views';
	import { workspaceHost } from '$reports/components/projects-sessions/hub-home/hubPersonalWorkspaceNavigation.svelte';
	import type { HubPageId } from '$reports/components/projects-sessions/hub-home/hubPagesShell.types';
	import {
		pageRunner,
		pageState,
		type PageModules
	} from '../../../../engine/src/lib/development-tooling/pageRunner';
	import { browserContext } from '../../utils/development-tooling/browserContext';
	import { pageIO, views } from './HubRootPage.views';

	let { page, modules }: { page: string; modules: PageModules } = $props();
	const { api } = browserContext();
	const host = workspaceHost();
	const id = untrack(() => page);
	const plan = views.workspace[id]!;
	const View = generated[id]!;
	const state = $state(pageState(plan));
	const runner = pageRunner({
		page: id,
		plan,
		io: pageIO(api),
		modules: untrack(() => modules),
		state,
		navigate: host && ((name) => host.navigate(name as HubPageId))
	});
	onMount(() => {
		void runner.start();
		return runner.stop;
	});
</script>

<View vm={runner.vm} />
