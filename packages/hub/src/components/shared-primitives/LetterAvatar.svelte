<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<!-- @harness-uid u_4y4tlb7p45 -->
<script module lang="ts">
	export const example = { letter: 'H' };
</script>

<script lang="ts">
	let { letter }: { letter: string } = $props();
</script>

<hx-span class="letter-avatar" data-harness-component="letter-avatar">{letter}</hx-span>

<style>
	.letter-avatar {
		box-sizing: border-box;
		display: inline-flex;
		flex-shrink: 0;
		align-items: center;
		justify-content: center;
		width: 36px;
		height: 36px;
		min-width: 0;
		min-height: 0;
		margin: 0;
		padding: 0;
		background: var(--hx-color-primary-tint);
		border: 0;
		border-radius: 10px;
		color: var(--hx-color-primary-ink);
		font-size: 15px;
		font-weight: 700;
		line-height: 1;
		white-space: nowrap;
	}
</style>
