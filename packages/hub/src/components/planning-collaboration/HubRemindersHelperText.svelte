<script module lang="ts">
	export const example = {
		text: 'Due first, then by time. A title opens the detail dialog (full text, Done, Snooze until). New reminder opens the Chief of Staff chat with "R"'
	};
</script>

<script lang="ts">
	let { text }: { text: string } = $props();
</script>

<p class="hub-reminders-helper-text">{text}</p>

<style>
	.hub-reminders-helper-text {
		box-sizing: border-box;
		width: 100%;
		max-width: 100%;
		margin: 0;
		padding: 8px 12px;
		border-left: 3px solid var(--hx-color-primary);
		background: color-mix(in srgb, var(--hx-color-primary) 10%, transparent);
		font-size: 12px;
		line-height: 1.5;
		overflow-wrap: anywhere;
		white-space: normal;
	}
</style>
