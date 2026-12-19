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
	<AppearanceSettings />
	{#if settingsPanel}{@render settingsPanel()}{/if}
	{@render children?.()}
	{#if accountPanel}<ListGroup title="Account">{@render accountPanel()}</ListGroup>{/if}
</hx-div>

<style>
	.settings {
		width: min(100%, 760px);
		margin: 0 auto;
		padding-bottom: 96px;
	}
</style>
