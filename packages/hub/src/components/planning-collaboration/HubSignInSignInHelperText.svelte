<!-- @harness-tier organism -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<script module lang="ts">
	export const example = {
		text: 'Use the same Google account on your phone and computer.'
	};
</script>

<script lang="ts">
	let { text }: { text: string } = $props();
</script>

<hx-section data-harness-component="hub-sign-in-sign-in-helper-text" class="sign-in-helper">
	<hx-p class="sign-in-helper-text">{text}</hx-p>
</hx-section>

<style>
	.sign-in-helper {
		box-sizing: border-box;
		width: 100%;
		max-width: 342px;
		margin: 0 auto;
		padding: 0;
	}
	.sign-in-helper-text {
		box-sizing: border-box;
		max-width: 182px;
		margin: 0 auto;
		padding: 0;
		font-size: var(--hx-type-size-compact);
		font-weight: var(--hx-style-weight-regular);
		line-height: var(--hx-space-20);
		text-align: center;
		text-rendering: geometricPrecision;
		color: var(--hx-color-text-muted);
	}
	@media (max-width: 600px) {
		.sign-in-helper {
			max-width: 290px;
		}
		.sign-in-helper-text {
			max-width: none;
			line-height: var(--hx-space-18);
		}
	}
</style>
