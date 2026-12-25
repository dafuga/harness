<!-- @harness-tier organism -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<script lang="ts">
	// The page itself is designs/page-views/settings.json. This file only connects its modules.
	import { untrack } from 'svelte';
	import { workspaceHost } from '$reports/components/projects-sessions/hub-home/hubPersonalWorkspaceNavigation.svelte';
	import { browserContext } from '../../utils/development-tooling/browserContext';
	import { pageApi } from './hubHomeClient';
	import type { HubBuiltSettingsProps } from './hubSettingsHost.types';
	import HubPageView from './HubPageView.svelte';
	import { appearanceModule } from './page-modules/appearanceModule.svelte';
	import { preferencesModule } from './page-modules/preferencesModule.svelte';
	import { pushModule } from './page-modules/pushModule.svelte';

	let { agents, preferences, storage }: HubBuiltSettingsProps = $props();
	const { session } = browserContext();
	const host = workspaceHost();

	function connect(account: string | undefined) {
		return {
			session: {
				get name() {
					return session.actor?.name?.trim() || null;
				},
				get signedIn() {
					return Boolean(session.actor);
				},
				signOut: () => session.signOut()
			},
			workspace: {
				get agents() {
					return agents ?? [];
				}
			},
			preferences: preferencesModule({
				account,
				storage,
				tasks: preferences ?? { split: true, layout: 'board' },
				shareTasks: host?.change
			}),
			appearance: appearanceModule(),
			push: pushModule(pageApi('settings'))
		};
	}
</script>

{#key session.actor?.id}
	<HubPageView page="settings" modules={untrack(() => connect(session.actor?.id))} />
{/key}
