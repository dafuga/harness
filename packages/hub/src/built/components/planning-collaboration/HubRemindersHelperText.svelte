<!-- @harness-uid u_whzvz3rk3o -->
<script module lang="ts">
	export const example = {
		text: 'Due first, then by time. A title opens the detail dialog (full text, Done, Snooze until). New reminder opens the Chief of Staff chat with "R"'
	};
</script>

<script lang="ts">
	let { text }: { text: string } = $props();
</script>

<div class="hub-reminders-helper-text">
	<p>{text}</p>
</div>

<style>
	.hub-reminders-helper-text {
		box-sizing: border-box;
		min-width: 0;
		max-width: 100%;
		padding: var(--hx-space-8) var(--hx-space-12);
		border: var(--hx-border-thin) solid var(--hx-color-warning-line);
		border-radius: var(--hx-radius-small);
		background: var(--hx-color-warning-soft);
	}

	p {
		margin: 0;
		color: var(--hx-color-text-supporting);
		font-size: var(--hx-type-size-sm);
		line-height: var(--hx-style-leading-normal);
		overflow-wrap: anywhere;
	}
</style>
