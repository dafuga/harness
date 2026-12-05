<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<!-- @harness-uid u_m6zw77sxan -->
<script module lang="ts">
	export const example = { text: 'Email and SMS' };
</script>

<script lang="ts">
	let { text }: { text: string } = $props();
</script>

<hx-li class="exclusion-list-row" data-harness-component="exclusion-list-row">
	<hx-span class="exclusion-list-row-text">{text}</hx-span>
</hx-li>

<style>
	.exclusion-list-row {
		display: flex;
		align-items: center;
		box-sizing: border-box;
		width: 510px;
		max-width: 100%;
		height: 20px;
		margin: 0;
		padding: 0;
		list-style: none;
	}

	.exclusion-list-row-text {
		display: block;
		margin: 0;
		padding: 0;
		color: var(--hx-color-chip-grey-text);
		font-size: 13px;
		font-weight: 400;
		line-height: 20px;
		white-space: nowrap;
	}
</style>
