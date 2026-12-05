<!-- @harness-tier organism -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<!-- @harness-uid u_mh5b7pzyzp -->
<script module lang="ts">
	export const example = {
		title: 'Run the weekly approvals',
		due: 'Due now',
		owner: 'Atlas · Weekly'
	};
</script>

<script lang="ts">
	let {
		title,
		due,
		owner,
		onOpen,
		onDone,
		onSnooze
	}: {
		title: string;
		due: string;
		owner: string;
		onOpen?: () => void;
		onDone?: () => void;
		onSnooze?: () => void;
	} = $props();
</script>

<hx-div class="reminder-row" data-harness-component="hub-reminders-reminder-row">
	<hx-div class="reminder-main">
		<hx-button class="reminder-title" type="button" onclick={onOpen}>{title}</hx-button>
		<hx-div class="reminder-meta">
			<hx-span class="reminder-due">{due}</hx-span>
			<hx-span class="reminder-owner">{owner}</hx-span>
		</hx-div>
	</hx-div>
	<hx-div class="reminder-actions">
		<hx-button class="reminder-action" type="button" aria-label="Mark done" onclick={onDone}>
			<hx-svg class="reminder-icon" viewBox="0 0 16 16">
				<hx-svg-path d="M3.5 8.5 6.5 11.5 12.5 4.5" />
			</hx-svg>
		</hx-button>
		<hx-button class="reminder-action" type="button" aria-label="Snooze" onclick={onSnooze}>
			<hx-svg class="reminder-icon" viewBox="0 0 16 16">
				<hx-svg-circle cx="8" cy="8" r="5.5" />
				<hx-svg-path d="M8 5.2V8l2 1.4" />
			</hx-svg>
		</hx-button>
	</hx-div>
</hx-div>

<style>
	.reminder-row {
		box-sizing: border-box;
		display: flex;
		align-items: center;
		gap: var(--hx-space-12);
		width: 100%;
		height: 61px;
		padding: 0 var(--hx-space-16);
		background: var(--hx-color-surface);
		border-bottom: var(--hx-border-thin) solid var(--hx-color-surface-card-line);
		border-radius: 0;
	}

	.reminder-main {
		flex: 1;
		min-width: 0;
	}

	.reminder-title {
		display: block;
		box-sizing: border-box;
		width: 100%;
		min-width: 0;
		min-height: 0;
		margin: 0;
		padding: 0;
		border: 0;
		border-radius: 0;
		background: transparent;
		color: var(--hx-color-text);
		font: inherit;
		font-size: var(--hx-type-size-compact);
		font-weight: var(--hx-style-weight-regular);
		line-height: var(--hx-style-leading-snug);
		text-align: left;
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
		cursor: pointer;
	}

	.reminder-meta {
		display: flex;
		align-items: center;
		gap: var(--hx-space-8);
		min-width: 0;
		height: var(--hx-space-18);
		margin-top: var(--hx-space-6);
		color: var(--hx-color-text-muted);
		font-size: var(--hx-type-size-2xs);
		font-weight: var(--hx-style-weight-regular);
		line-height: var(--hx-style-leading-label);
		white-space: nowrap;
	}

	.reminder-due {
		display: inline-flex;
		flex: none;
		align-items: center;
		box-sizing: border-box;
		height: var(--hx-space-18);
		padding: 0 var(--hx-space-6);
		background: var(--hx-color-primary-soft);
		border: var(--hx-border-thin) solid var(--hx-color-warning-line);
		border-radius: var(--hx-radius-xsmall);
		color: var(--hx-color-text);
		font-size: var(--hx-type-size-2xs);
		font-weight: var(--hx-style-weight-regular);
		line-height: var(--hx-style-leading-label);
		white-space: nowrap;
	}

	.reminder-owner {
		min-width: 0;
		overflow: hidden;
		text-overflow: ellipsis;
	}

	.reminder-actions {
		display: flex;
		flex: none;
		gap: var(--hx-space-14);
	}

	.reminder-action {
		display: grid;
		box-sizing: border-box;
		place-items: center;
		width: var(--hx-space-28);
		min-width: 0;
		height: var(--hx-space-28);
		min-height: 0;
		margin: 0;
		padding: 0;
		background: transparent;
		border: var(--hx-border-thin) solid var(--hx-color-surface-card-line);
		border-radius: var(--hx-radius-round);
		color: var(--hx-color-text-muted);
		cursor: pointer;
	}

	.reminder-icon {
		width: var(--hx-space-14);
		height: var(--hx-space-14);
		fill: none;
		stroke: var(--hx-color-text-muted);
		stroke-width: var(--hx-border-medium);
	}

	@media (max-width: 600px) {
		.reminder-row {
			display: none;
		}
	}
</style>
