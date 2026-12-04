<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<!-- @harness-uid u_pohjlbui32 -->
<script module lang="ts">
	export const example = {
		text: 'live'
	};
</script>

<script lang="ts">
	let { text }: { text: string } = $props();
</script>

<hx-span class="status-badge" data-harness-component="status-badge"
	><hx-span class="status-badge-dot" aria-hidden="true"></hx-span><hx-span class="status-badge-text"
		>{text}</hx-span
	></hx-span
>

<style>
	.status-badge {
		display: inline-flex;
		align-items: center;
		box-sizing: border-box;
		gap: 6px;
		width: auto;
		min-width: 0;
		height: 25px;
		margin: 0;
		padding: 3px 10px;
		border: 1px solid var(--hx-color-success-line);
		border-radius: 999px;
		background: var(--hx-color-success-soft);
		color: var(--hx-color-success-ink);
		font-size: 12px;
		font-weight: 600;
		line-height: 17px;
		white-space: nowrap;
	}

	.status-badge-dot {
		display: block;
		flex: 0 0 auto;
		box-sizing: border-box;
		width: 6px;
		height: 7px;
		margin: 0;
		padding: 0;
		border-radius: 50%;
		background: var(--hx-color-chip-run-text);
	}

	.status-badge-text {
		display: inline;
		white-space: nowrap;
	}
</style>
