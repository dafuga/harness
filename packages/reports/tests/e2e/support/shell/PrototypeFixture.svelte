<!-- @harness-tier organism -->
<script lang="ts">
	import PrototypePage from '../../../../src/components/projects-sessions/hub-home/PrototypePage.svelte';

	const selection = {
		part: 'hub.home',
		projectId: '00000000-1111-4111-8111-000000000000',
		commit: 'a'.repeat(40),
		branch: 'main',
		version: 'v001'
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
	async function read() {
		return review;
	}
</script>

{#snippet liveHome()}
	<section data-testid="live-home">
		<h2>Live home marker</h2>
		<p>Today live Home body</p>
	</section>
{/snippet}

<PrototypePage {selection} {read} close={() => {}} livePages={{ home: liveHome }} />
