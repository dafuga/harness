<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../shared-primitives/atoms -->
<script lang="ts">
	import EmptyMessage from './EmptyMessage.svelte';

	let { query = '' }: { query?: string } = $props();
</script>

<hx-section
	class="pmt-wrap"
	data-part="ProjectModulesTab"
	data-harness-component="project-modules-tab"
	aria-label="Modules"
>
	<EmptyMessage
		title={query.trim() ? 'No matching modules' : 'No modules listed yet'}
		text={query.trim()
			? 'Try a different search.'
			: 'Factory steps and shared modules are not in this parts feed yet.'}
	/>
</hx-section>
