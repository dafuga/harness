<script module lang="ts">
	export const example = {
		guidance:
			'Due first, then by time. A title opens the detail dialog (full text, Done, Snooze until). New reminder opens the Chief of Staff chat with "R"…'
	};
</script>

<script lang="ts">
	let { guidance }: { guidance: string } = $props();
</script>

<p class="helper-text">{guidance}</p>

<style>
	.helper-text {
		box-sizing: border-box;
		max-width: 100%;
		margin: 0;
		padding: 0 0 0 var(--hx-space-8);
		border-left: 2px solid var(--hx-color-primary);
		color: var(--hx-color-text-muted);
		font-size: var(--hx-type-size-xs);
		line-height: 1.6;
		overflow-wrap: anywhere;
	}
</style>
