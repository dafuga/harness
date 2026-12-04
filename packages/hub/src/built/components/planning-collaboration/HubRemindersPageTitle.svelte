<!-- @harness-uid u_7wiji6mysd -->
<script module lang="ts">
	export const example = {
		title: 'Reminders'
	};
</script>

<script lang="ts">
	import SectionHeading from '../shared-primitives/SectionHeading.svelte';

	let { title }: { title: string } = $props();
</script>

<SectionHeading {title} groups={[]} />
