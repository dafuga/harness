<!-- @harness-tier organism -->
<!-- @harness-atoms ../../shared-primitives/atoms -->
<script lang="ts">
	import type { Snippet } from 'svelte';
	import Modal from '../../shared-primitives/Modal.svelte';
	let {
		title,
		close,
		children,
		footer
	}: { title: string; close: () => void; children: Snippet; footer?: Snippet } = $props();
</script>

<!-- A page file shows this with `when`, so it is open for as long as it exists. -->
<Modal open {title} variant="text" onClose={() => close()} {children} {footer} />
