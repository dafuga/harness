<script module lang="ts">
	export const example = {
		splitWorkPersonal: true,
		notificationsStatus: 'Enabled on this device',
		accountLabel: 'Signed in'
	};
</script>

<script lang="ts">
	let {
		splitWorkPersonal = true,
		notificationsStatus = 'Enabled on this device',
		accountLabel = 'Signed in',
		onToggleSplit,
		onOpenNotifications,
		onOpenDevices
	}: {
		splitWorkPersonal?: boolean;
		notificationsStatus?: string;
		accountLabel?: string;
		onToggleSplit?: (next: boolean) => void;
		onOpenNotifications?: () => void;
		onOpenDevices?: () => void;
	} = $props();

	let splitOverride = $state<boolean | null>(null);
	let splitChecked = $derived(splitOverride ?? splitWorkPersonal);

	function toggleSplit() {
		const next = !splitChecked;
		splitOverride = next;
		onToggleSplit?.(next);
	}
</script>

<main class="hx-page" aria-label="Settings">
	<h1>Settings</h1>

	<section class="hx-card" aria-label="Tasks settings">
		<div class="hx-row">
			<div class="hx-copy">
				<strong>Split work and personal</strong>
				<span class="hx-muted">Shows Work, Personal and Both at the top of Tasks.</span>
			</div>
			<button
				type="button"
				role="switch"
				class="hx-switch"
				aria-checked={splitChecked}
				aria-label="Split work and personal"
				onclick={toggleSplit}
			>
				{splitChecked ? 'On' : 'Off'}
			</button>
		</div>
		<div class="hx-row">
			<div class="hx-copy">
				<strong>Notifications</strong>
				<span class="hx-muted">{notificationsStatus}</span>
			</div>
			<button type="button" class="hx-sec" onclick={onOpenNotifications}>Manage</button>
		</div>
		<div class="hx-row">
			<div class="hx-copy">
				<strong>Devices</strong>
				<span class="hx-muted">{accountLabel}</span>
			</div>
			<button type="button" class="hx-sec" onclick={onOpenDevices}>Connect</button>
		</div>
	</section>
</main>

<style>
	.hx-page {
		display: grid;
		align-content: start;
		min-height: 100dvh;
		box-sizing: border-box;
		gap: var(--hx-space-20);
		padding: var(--hx-space-24);
		background: var(--hx-color-background);
		color: var(--hx-color-text);
	}
	.hx-page h1 {
		margin: 0;
		font-size: var(--hx-type-size-2xl);
	}
	.hx-card {
		border-radius: var(--hx-radius-large);
		border: var(--hx-border-thin) solid var(--hx-color-surface-card-line);
		background: var(--hx-color-surface-card);
	}
	.hx-row {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: var(--hx-space-12);
		padding: var(--hx-space-14) var(--hx-space-16);
		border-bottom: var(--hx-border-thin) solid var(--hx-color-border);
	}
	.hx-row:last-child {
		border-bottom: 0;
	}
	.hx-copy {
		display: grid;
		gap: var(--hx-space-2);
	}
	.hx-switch,
	.hx-sec {
		min-width: var(--hx-space-44);
		min-height: var(--hx-space-44);
		padding: 0 var(--hx-space-16);
		border-radius: var(--hx-radius-pill);
		border: var(--hx-border-thin) solid var(--hx-color-secondary);
		background: transparent;
		color: var(--hx-color-text);
		font-size: var(--hx-type-size-sm);
		font-weight: var(--hx-style-weight-semibold);
		cursor: pointer;
	}
	.hx-switch[aria-checked='true'] {
		border-color: var(--hx-color-primary-line);
		background: var(--hx-color-primary-soft);
		color: var(--hx-color-primary-ink);
	}
	.hx-muted {
		font-size: var(--hx-type-size-sm);
		color: var(--hx-color-text-muted);
	}
</style>
