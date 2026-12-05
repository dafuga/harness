<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<!-- @harness-uid u_ksf4bu5kes -->
<script module lang="ts">
	export const example = {
		title: 'Sign in to github.com',
		detail: 'Atlas-Mac, tracker item TRK-2041, needs a verification code',
		time: '42s'
	};
</script>

<script lang="ts">
	let {
		title,
		detail,
		time
	}: {
		title: string;
		detail: string;
		time: string;
	} = $props();
</script>

<hx-button class="pending-request-row" type="button">
	<hx-span class="pending-main">
		<hx-span class="pending-title">{title}</hx-span>
		<hx-span class="pending-detail">{detail}</hx-span>
	</hx-span>
	<hx-span class="pending-time">{time}</hx-span>
</hx-button>

<style>
	button.pending-request-row {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 16px;
		box-sizing: border-box;
		width: 100%;
		min-height: 61px;
		margin: 0;
		padding: 12px 16px;
		border: 0;
		border-bottom: 1px solid var(--hx-color-surface-card-line);
		border-radius: 0;
		background: var(--hx-color-surface);
		box-shadow: none;
		color: var(--hx-color-text);
		font: inherit;
		text-align: left;
		appearance: none;
		-webkit-appearance: none;
		cursor: pointer;
	}

	span.pending-main {
		display: block;
		flex: 1 1 auto;
		min-width: 0;
	}

	span.pending-title {
		display: block;
		font-size: 13px;
		font-weight: 600;
		line-height: 19px;
		color: var(--hx-color-text);
		white-space: nowrap;
	}

	span.pending-detail {
		display: block;
		font-size: 11px;
		font-weight: 400;
		line-height: 16px;
		color: var(--hx-color-text-muted);
		white-space: nowrap;
	}

	span.pending-time {
		display: block;
		flex: none;
		font-size: 12px;
		font-weight: 400;
		line-height: 16px;
		color: var(--hx-color-text-muted);
		white-space: nowrap;
	}
</style>
