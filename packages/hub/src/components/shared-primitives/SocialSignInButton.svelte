<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<script lang="ts">
	let { label = 'SocialSignInButton' }: { label?: string } = $props();
</script>

<hx-section data-harness-component="social-sign-in-button">
	<hx-h2>{label}</hx-h2>
</hx-section>
