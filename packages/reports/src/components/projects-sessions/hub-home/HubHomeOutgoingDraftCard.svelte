<!-- @harness-tier organism -->
<!-- @harness-atoms ../../shared-primitives/atoms -->
<!-- @harness-uid u_4f4poxrujm -->
<script lang="ts">
	import DraftCard from './DraftCard.svelte';
	import { draftScope } from './hubSendCardState';
	import type { HomeOutgoingActions, HomeOutgoingDraft } from './hubHomeOutgoingDraft.types';
	let {
		draft,
		send,
		discard,
		edit
	}: {
		draft: HomeOutgoingDraft;
		send: HomeOutgoingActions['send'];
		discard: HomeOutgoingActions['discard'];
		edit: (draft: HomeOutgoingDraft, trigger: HTMLButtonElement) => void;
	} = $props();
</script>

{#key draftScope(draft)}
	<DraftCard {draft} {send} {discard} openEditor={edit} />
{/key}
