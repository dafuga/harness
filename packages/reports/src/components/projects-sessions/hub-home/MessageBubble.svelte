<!-- @harness-tier organism -->
<!-- @harness-atoms ../../shared-primitives/atoms -->
<script lang="ts">
	import LinkifiedText from '$reports/components/shared-primitives/LinkifiedText.svelte';
	let { from, text, time }: { from: 'agent' | 'you'; text: string; time: string } = $props();
</script>

<hx-div
	class="hp-chat-bubble"
	data-part="MessageBubble"
	data-harness-component="message-bubble"
	data-from={from}
>
	<hx-p class="hp-chat-text"><LinkifiedText {text} /></hx-p>
	<hx-span class="hp-chat-time">{time}</hx-span>
</hx-div>

<style>
	div {
		min-width: 0;
		overflow-wrap: anywhere;
	}
	p {
		white-space: pre-wrap;
	}
</style>
