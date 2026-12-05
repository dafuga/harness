<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<script module lang="ts">
	export const example = {
		text: 'How it works',
		href: '#how-it-works'
	};
</script>

<script lang="ts">
	let { text, href }: { text: string; href: string } = $props();
</script>

<hx-a data-harness-component="text-link" class="text-link" {href}>{text}</hx-a>

<style>
	.text-link,
	.text-link:visited,
	.text-link:hover,
	.text-link:active {
		display: inline-block;
		margin: 0;
		padding: 0;
		border: 0;
		border-radius: 0;
		background: transparent;
		box-shadow: none;
		opacity: 1;
		color: var(--hx-color-chip-grey-text);
		font-size: 14px;
		font-weight: 400;
		line-height: 1.4;
		text-decoration: none;
		text-decoration-line: none;
		white-space: nowrap;
	}

	.text-link::before,
	.text-link::after {
		content: none;
		display: none;
	}
</style>
