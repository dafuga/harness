<!-- @harness-tier organism -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<script module lang="ts">
	export const example = {
		text: 'Connected as ada-example. The server checks again that you administer the repository.'
	};
</script>

<script lang="ts">
	let { text }: { text: string } = $props();
</script>

<hx-footer
	class="connected-note"
	data-harness-component="hub-new-project-dialog-connected-account-note"
>
	<hx-p class="connected-note-text">{text}</hx-p>
</hx-footer>

<style>
	.connected-note {
		box-sizing: border-box;
		display: block;
		width: 100%;
		max-width: 470px;
		margin: 0;
		padding: 0;
		border: 0;
		border-radius: 0;
		background: none;
		box-shadow: none;
	}

	.connected-note-text {
		box-sizing: border-box;
		display: block;
		width: 100%;
		min-width: 0;
		height: 40px;
		margin: 0;
		padding: 0 var(--hx-space-1);
		border: 0;
		background: none;
		color: var(--hx-color-text-muted);
		font-size: var(--hx-type-size-compact);
		font-weight: 400;
		line-height: 1.54;
		text-align: left;
		overflow-wrap: anywhere;
	}

	@media (max-width: 600px) {
		.connected-note {
			width: auto;
			max-width: none;
			margin: 0 var(--hx-space-20);
		}

		.connected-note-text {
			height: auto;
			padding: 0;
		}
	}
</style>
