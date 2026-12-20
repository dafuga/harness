<!-- @harness-tier organism -->
<!-- @harness-atoms ../../shared-primitives/atoms -->
<!-- @harness-uid u_z4gkt5a33b -->
<script lang="ts">
	import DraftCard from './DraftCard.svelte';
	import type { DraftCardProps } from './DraftCard.types';

	let { draft, send, discard, edit, onCopy, editedByUser }: DraftCardProps = $props();
</script>

<DraftCard {draft} {send} {discard} {edit} {onCopy} {editedByUser} />
