<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->

<script module lang="ts">
	export const example: { title: string; groups: string[] } = {
		title: 'Reminders',
		groups: []
	};
</script>

<script lang="ts">
	import SectionHeading from '../shared-primitives/SectionHeading.svelte';

	let { title, groups }: { title: string; groups: string[] } = $props();
</script>

<SectionHeading {title} {groups} />
