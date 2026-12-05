<!-- @harness-tier organism -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<!-- @harness-uid u_yxjm2mmejp -->
<script module lang="ts">
	export const example = {
		name: 'Daniel Fugere',
		detail: 'Signed in with Google',
		role: 'Owner'
	};
</script>

<script lang="ts">
	import type { Snippet } from 'svelte';
	import Avatar from './Avatar.svelte';
	import RoleAndStatusBadge from './RoleAndStatusBadge.svelte';

	let {
		name,
		detail,
		role,
		nameAdornment
	}: {
		name: string;
		detail: string;
		role: string;
		nameAdornment?: Snippet;
	} = $props();
</script>

<hx-div class="person-list-item" data-harness-component="person-list-item">
	<hx-div class="person-avatar">
		<Avatar />
	</hx-div>
	<hx-div class="person-details">
		<hx-div class="person-name-line">
			<hx-span class="person-name">{name}</hx-span>
			{#if nameAdornment}{@render nameAdornment()}{/if}
		</hx-div>
		<hx-span class="person-detail">{detail}</hx-span>
	</hx-div>
	<hx-div class="person-role">
		<RoleAndStatusBadge text={role} />
	</hx-div>
</hx-div>

<style>
	.person-list-item {
		display: flex;
		box-sizing: border-box;
		align-items: center;
		gap: var(--hx-space-16);
		width: 100%;
		padding: var(--hx-space-16) var(--hx-space-20);
		border-top: 1px solid var(--hx-color-border);
		border-radius: 0;
		background: var(--hx-color-surface);
	}

	.person-avatar {
		display: flex;
		flex: 0 0 auto;
	}

	.person-details {
		display: flex;
		flex: 1 1 auto;
		min-width: 0;
		flex-direction: column;
	}

	.person-name-line {
		display: flex;
		min-width: 0;
		align-items: center;
		gap: var(--hx-space-8);
	}

	.person-name {
		display: block;
		min-width: 0;
		color: var(--hx-color-text);
		font-size: 15px;
		font-weight: 600;
		line-height: 20px;
		white-space: nowrap;
	}

	.person-detail {
		display: block;
		color: var(--hx-color-text-muted);
		font-size: 13px;
		font-weight: 400;
		line-height: 18px;
		white-space: nowrap;
	}

	.person-role {
		display: flex;
		flex: 0 0 auto;
	}

	@media (max-width: 480px) {
		.person-name,
		.person-detail {
			white-space: normal;
			overflow-wrap: anywhere;
		}
	}
</style>
