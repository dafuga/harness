<!-- @harness-tier organism -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<script lang="ts">
	import { onMount } from 'svelte';
	import { resolve } from '$app/paths';
	import AboutPage from './AboutPage.svelte';
	import { homeDownloadConfig } from '../../configs/public-site/homeDownloadConfig';
	import { signInState } from '../../lib/factories/SignInFactory';
	import { browserContext } from '../../utils/development-tooling/browserContext';
	import { publishedDownload } from '../../utils/public-site/publishedDownload';
	const { session } = browserContext();
	const { mac, ios } = homeDownloadConfig;
	/** Null until the Hub confirms it serves the archive; publishing switches it on, no rebuild. */
	let download = $state<string | null>(null);
	const checking = $derived(signInState(session.status, false).screen === 'checking');
	onMount(() => {
		let current = true;
		void publishedDownload(mac.path, mac.mediaType).then((found) => {
			if (current) download = found;
		});
		return () => {
			current = false;
		};
	});
</script>

<AboutPage
	state={!checking ? 'default' : session.error ? 'unavailable' : 'loading'}
	{download}
	{ios}
	enter={session.actor ? resolve('/projects') : resolve('/')}
	entry={session.actor ? 'Your projects' : 'Sign in'}
	retry={() => void session.refresh()}
/>
