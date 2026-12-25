<!-- @harness-tier layout -->
<!-- @harness-atoms ../../shared-primitives/atoms -->
<script lang="ts">
	import type { Snippet } from 'svelte';
	let {
		part,
		component,
		look,
		children
	}: { part: string; component: string; look: string; children: Snippet } = $props();
</script>

<hx-div class={'oh-page ' + look} data-harness-component={component} data-part={part}>
	{@render children()}
</hx-div>
