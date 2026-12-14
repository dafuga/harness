<script lang="ts">
	let {
		view,
		banner,
		retryable = false,
		onRetry
	}: {
		view: 'unconnected' | 'loading' | 'stale' | 'error';
		banner: string;
		retryable?: boolean;
		onRetry?: () => void;
	} = $props();
</script>

{#if view === 'loading'}
	<div class="v13-live-banner v13-live-loading" role="status" aria-busy="true" data-live-state="loading">
		<p>{banner}</p>
	</div>
{:else if view === 'stale'}
	<div class="v13-live-banner v13-live-stale" role="status" data-live-state="stale">
		<p>{banner}</p>
		{#if retryable && onRetry}
			<button type="button" class="v13-live-retry" onclick={onRetry}>Try again</button>
		{/if}
	</div>
{:else}
	<div class="v13-live-banner v13-live-notice" role="status" data-live-state={view} data-not-connected={view === 'unconnected' ? 'true' : undefined}>
		<p>{banner}</p>
		{#if retryable && onRetry}
			<button type="button" class="v13-live-retry" onclick={onRetry}>Try again</button>
		{/if}
	</div>
{/if}

<style>
	.v13-live-banner {
		margin: 16px 0;
		padding: 14px 18px;
		border-radius: 12px;
		border: 1px solid #d97706;
		background: #fffbeb;
		color: #92400e;
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 12px;
		font-size: 14px;
	}
	.v13-live-banner p { margin: 0; }
	.v13-live-loading { border-color: #d5d0c0; background: #fafcfe; color: #5a6674; }
	.v13-live-stale { border-color: #c7d2fe; background: #eef2ff; color: #1e3a8a; font-size: 13px; padding: 10px 14px; }
	.v13-live-retry {
		padding: 6px 14px;
		border-radius: 8px;
		border: 1px solid currentColor;
		background: #ffffff;
		color: inherit;
		font-weight: 600;
		cursor: pointer;
	}
</style>
