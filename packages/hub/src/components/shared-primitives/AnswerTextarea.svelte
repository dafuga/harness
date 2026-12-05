<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<!-- @harness-uid u_jzuixfbb4x -->
<script module lang="ts">
	export const example = { placeholder: 'Write your answer…', label: 'Your answer' };
</script>

<script lang="ts">
	let { placeholder, label }: { placeholder: string; label: string } = $props();
</script>

<hx-textarea aria-label={label} {placeholder} data-harness-component="answer-textarea"
></hx-textarea>

<style>
	textarea {
		box-sizing: border-box;
		display: block;
		width: 471px;
		max-width: 100%;
		height: 280px;
		margin: 0;
		padding: 12px 14px 12px 14px;
		border: 1px solid var(--hx-color-primary-line-strong);
		border-radius: 10px;
		background: var(--hx-color-surface-card);
		color: var(--hx-color-text);
		box-shadow: 0 0 0 3px color-mix(in srgb, var(--hx-gold) 16%, transparent);
		font: inherit;
		font-size: 15px;
		font-weight: 400;
		line-height: 1.4;
		resize: both;
		outline: none;
	}

	textarea::placeholder {
		color: var(--hx-color-text-muted);
		opacity: 1;
	}

	textarea:focus {
		outline: none;
	}
</style>
