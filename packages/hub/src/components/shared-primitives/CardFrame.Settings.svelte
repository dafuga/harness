<!-- @harness-tier molecule -->
<!-- @harness-uid u_ojypl7vd5g -->
<!-- Loaded by CardFrame.svelte after its base rules; the settings rules are keyed by the data attribute and the settings class so they outrank the scoped base rule. -->
<script lang="ts">
	// Style-only component: this empty TS script gives the file a typed module so Hub (allowJs: false) can import it.
</script>

<style>
	:global {
		/* The settings account frame (HubSettingsHomePage, ContentCardFrame): 696x68 desktop row with 16px 20px padding and radius 12. The approved phone shows account and sign-out separately, so this variant makes no phone equivalence claim. */
		[data-harness-component='card-frame'].card-frame.settings {
			flex-direction: row;
			align-items: center;
			justify-content: space-between;
			gap: 16px;
			width: 696px;
			max-width: 100%;
			height: 68px;
			padding: 16px 20px;
			background: var(--hx-color-surface);
			border: 1px solid var(--hx-color-surface-card-line);
			border-radius: 12px;
		}
	}
</style>
