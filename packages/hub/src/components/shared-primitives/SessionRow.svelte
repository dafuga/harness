<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<script module lang="ts">
	export const example = {
		title: '{session title}',
		href: '#session',
		origin: '{origin}'
	};
</script>

<script lang="ts">
	let {
		title,
		href,
		origin
	}: {
		title: string;
		href: string;
		origin: string;
	} = $props();
</script>

<hx-div class="session-row" data-harness-component="session-row">
	<hx-a class="session-title" {href}>{title}</hx-a>
	<hx-span class="session-origin">From {origin}</hx-span>
</hx-div>

<style>
	.session-row {
		box-sizing: border-box;
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: var(--hx-space-12);
		max-width: 552px;
		padding: var(--hx-space-10) var(--hx-space-12);
		border: 1px solid var(--hx-color-surface-card-line);
		border-radius: var(--hx-radius-small);
		background: var(--hx-color-surface-card);
	}

	.session-title {
		min-width: 0;
		margin: 0;
		padding: 0;
		color: var(--hx-color-info-ink);
		font-size: 14px;
		font-weight: 700;
		text-decoration: underline;
		white-space: nowrap;
	}

	.session-origin {
		box-sizing: border-box;
		display: inline-flex;
		flex: none;
		align-items: center;
		height: 21px;
		margin: 0;
		padding: var(--hx-space-2) var(--hx-space-8);
		border-radius: var(--hx-radius-pill);
		background: var(--hx-color-chip-run);
		color: var(--hx-color-success-ink);
		font-size: 12px;
		font-weight: 700;
		line-height: 17px;
		white-space: nowrap;
	}
</style>
