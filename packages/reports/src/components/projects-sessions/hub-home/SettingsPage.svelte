<!-- @harness-tier organism -->
<!-- @harness-atoms ../../shared-primitives/atoms -->
<script lang="ts">
	import type { Snippet } from 'svelte';
	import type { TaskPreferences } from '$reports/lib/projects-sessions/hub-home/SettingsFactory';
	import AppearanceSettings from '$reports/components/shared-primitives/AppearanceSettings.svelte';
	import ListGroup from './ListGroup.svelte';
	import SettingRow from './SettingRow.svelte';
	import '$reports/lib/styles/hub-home/opus-home.css';
	let {
		preferences,
		saved,
		change,
		accountPanel,
		settingsPanel,
		children
	}: {
		preferences: TaskPreferences;
		saved: boolean;
		change: (next: TaskPreferences) => void;
		accountPanel?: Snippet;
		settingsPanel?: Snippet;
		children?: Snippet;
	} = $props();
</script>

<hx-div class="oh-page settings" data-harness-component="settings-page">
	{#if accountPanel}
		<ListGroup title="Account">
			<hx-div class="account-details">{@render accountPanel()}</hx-div>
		</ListGroup>
	{/if}
	<ListGroup title="Tasks">
		<SettingRow
			name="Split work and personal"
			help="Show the work and personal icons beside search."
			value={preferences.split}
			changed={(split) => change({ ...preferences, split: split === true })}
		/>
		<SettingRow
			name="Layout"
			help="How the Tasks page is drawn."
			value={preferences.layout}
			options={[
				{ label: 'Board', value: 'board' },
				{ label: 'List', value: 'list' }
			]}
			changed={(layout) => change({ ...preferences, layout: layout === 'list' ? 'list' : 'board' })}
		/>
		{#if !saved}<hx-p role="alert">This choice will reset when the app closes.</hx-p>{/if}
	</ListGroup>
	<ListGroup title="Appearance">
		<hx-div class="colours">
			<hx-div>
				<hx-strong>Colours</hx-strong>
				<hx-p>Applies to this device only. System follows its light or dark setting.</hx-p>
			</hx-div>
			<AppearanceSettings />
		</hx-div>
	</ListGroup>
	{#if settingsPanel}{@render settingsPanel()}{/if}
	{@render children?.()}
</hx-div>

<style>
	.settings {
		padding-bottom: var(--hx-layout-bar-clearance-phone);
	}

	.settings :global(:is(.hub-list, .hh-notify)) {
		min-width: 0;
		padding: var(--hx-space-16);
		background: var(--oh-card);
		border: var(--hx-border-thin) solid var(--oh-line);
		border-radius: var(--hx-radius-panel);
	}

	.colours {
		display: grid;
		align-items: center;
		gap: var(--hx-space-12);
		padding-block: var(--hx-space-8);
	}

	.colours p {
		margin-top: var(--hx-space-4);
	}

	/* The workspace supplies the heading and guidance. Keep the shared picker and save alert. */
	.colours :global(.appearance-settings) {
		min-width: 0;
		padding: 0;
		border: 0;
		background: transparent;
	}

	.colours :global(.appearance-settings > :is(h2, small)) {
		display: none;
	}

	.settings :global(:is(.appearance-choice, .setting [role='group'])) {
		gap: var(--hx-space-2);
		padding: var(--hx-space-3);
		border-color: var(--oh-line);
		border-radius: var(--hx-radius-pill);
		background: var(--hx-color-surface);
	}

	.settings :global(button[aria-pressed]) {
		border-radius: var(--hx-radius-pill);
		box-shadow: none;
		color: var(--oh-muted);
	}

	.settings :global(button[aria-pressed='true']) {
		background: var(--oh-line);
		color: inherit;
		font-weight: var(--hx-style-weight-semibold);
	}

	.settings :global(.hh-notify),
	.account-details {
		display: flex;
		align-items: center;
		flex-wrap: wrap;
		gap: var(--hx-space-8) var(--hx-space-16);
	}

	/* Keep the feedback action beside its prompt, clear of the floating chat controls. */
	.settings :global(.feedback) {
		justify-content: flex-start;
	}

	.settings :global(.hh-notify) {
		justify-content: space-between;
	}

	.settings :global(.hh-notify-action),
	.account-details :global(button) {
		min-height: var(--hx-space-44);
		border-radius: var(--hx-radius-pill);
	}

	@media (min-width: 720px) {
		.settings :global(.hh-notify-action) {
			order: 1;
		}

		.colours {
			grid-template-columns: minmax(0, 1fr) auto;
			padding-block: var(--hx-space-12);
		}
	}

	.account-details :global(span) {
		max-width: 100%;
		white-space: normal;
		overflow-wrap: anywhere;
	}

	.account-details :global(.account-name) {
		font-weight: var(--hx-style-weight-semibold);
	}

	.account-details :global(:is(.account-email, .account-devices)) {
		color: var(--oh-muted);
		flex-basis: 100%;
	}

	.account-details :global(a) {
		display: inline-flex;
		align-items: center;
		min-height: var(--hx-space-44);
	}

	@media (max-width: 719px) {
		.settings :global(:is(.hub-list, .hh-notify)) {
			padding: var(--hx-space-12);
		}

		.settings :global(:is(.appearance-choice, .setting [role='group'], .hh-notify-action)) {
			width: 100%;
			flex-basis: 100%;
		}

		.settings :global(.setting) {
			padding-block: var(--hx-space-8);
		}

		.settings :global(button[aria-pressed]) {
			flex: 1;
			padding-inline: var(--hx-space-4);
		}
	}
</style>
