<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<!-- @harness-uid u_t4ddlzsb4c -->
<script module lang="ts">
	export const example = { label: 'Send answer' };
</script>

<script lang="ts">
	let { label }: { label: string } = $props();
</script>

<hx-button class="send-answer-button" type="button">{label}</hx-button>

<style>
	.send-answer-button {
		box-sizing: border-box;
		display: inline-flex;
		align-items: center;
		justify-content: center;
		width: 125px;
		height: 40px;
		min-width: 0;
		margin: 0;
		padding: 0 18px;
		border: 1px solid var(--hx-gold);
		border-radius: 8px;
		background: var(--hx-gold);
		color: var(--hx-color-primary-contrast);
		font-size: 14px;
		font-weight: 600;
		font-family: inherit;
		letter-spacing: normal;
		line-height: normal;
		white-space: nowrap;
		cursor: pointer;
		opacity: var(--hx-opacity-disabled);
	}
</style>
