<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<script module lang="ts">
	export const example = {
		name: 'Daniel Fugere',
		status: 'Signed in with Google',
		signOutLabel: 'Sign out'
	};
</script>

<script lang="ts">
	let {
		name,
		status,
		signOutLabel,
		onsignout
	}: {
		name: string;
		status: string;
		signOutLabel: string;
		onsignout?: () => void;
	} = $props();
</script>

<hx-div class="content-card-frame" data-harness-component="content-card-frame">
	<hx-div class="content-card-account">
		<hx-span class="content-card-name">{name}</hx-span>
		<hx-span class="content-card-dot" aria-hidden="true"></hx-span>
		<hx-span class="content-card-status">{status}</hx-span>
	</hx-div>
	<hx-button class="content-card-sign-out" type="button" onclick={onsignout}>
		<hx-svg class="content-card-icon" viewBox="0 0 16 16" aria-hidden="true">
			<hx-svg-path
				d="M9.5 3H13v10H9.5M6.5 5.5 4 8l2.5 2.5M4 8h6"
				fill="none"
				stroke="currentColor"
				stroke-width="1.5"
				stroke-linecap="round"
				stroke-linejoin="round"
			></hx-svg-path>
		</hx-svg>
		<hx-span class="content-card-sign-out-label">{signOutLabel}</hx-span>
	</hx-button>
</hx-div>

<style>
	.content-card-frame {
		box-sizing: border-box;
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 16px;
		width: 696px;
		max-width: 100%;
		height: 68px;
		margin: 0;
		padding: 16px 20px;
		background: var(--hx-color-surface);
		border: 1px solid var(--hx-color-surface-card-line);
		border-radius: 12px;
	}

	.content-card-account {
		display: flex;
		align-items: center;
		gap: 8px;
		min-width: 0;
		font-size: 14px;
		line-height: 1.3;
		white-space: nowrap;
	}

	.content-card-name {
		color: var(--hx-color-text);
		font-size: 14px;
		font-weight: 700;
		white-space: nowrap;
	}

	.content-card-dot {
		display: inline-block;
		flex: 0 0 4px;
		width: 4px;
		height: 4px;
		border-radius: 50%;
		background: var(--hx-color-chip-grey-text);
	}

	.content-card-status {
		color: var(--hx-color-chip-grey-text);
		font-size: 14px;
		font-weight: 400;
		white-space: nowrap;
	}

	.content-card-sign-out {
		box-sizing: border-box;
		display: inline-flex;
		align-items: center;
		flex: 0 0 auto;
		gap: 6px;
		width: 104px;
		min-width: 0;
		height: 34px;
		margin: 0;
		padding: 0 14px;
		background: var(--hx-color-surface);
		border: 1px solid var(--hx-color-info-line);
		border-radius: 8px;
		color: var(--hx-color-text);
		font-family: inherit;
		font-size: 13px;
		font-weight: 700;
		line-height: 1;
		white-space: nowrap;
		cursor: pointer;
	}

	.content-card-icon {
		display: block;
		flex: 0 0 16px;
		width: 16px;
		height: 16px;
	}

	.content-card-sign-out-label {
		white-space: nowrap;
	}
</style>
