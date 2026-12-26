<!-- @harness-tier organism -->
<!-- @harness-atoms ../shared-primitives/atoms -->
<!-- @harness-uid u_zvn5kepndf -->
<script lang="ts">
	import { useEngine } from '@harness/engine/components';
	import SettingRow from './hub-home/SettingRow.svelte';

	let { name, help }: { name: string; help: string } = $props();
	const engine = useEngine();
	const settings = engine.use('settings', 'me');
	async function change(enabled: boolean | string) {
		if (typeof enabled === 'boolean')
			await engine.update('settings', 'me', { quietHours: enabled }).catch(() => {
				/* The page reports failed writes. */
			});
	}
</script>

<SettingRow
	{name}
	{help}
	value={typeof settings.quietHours === 'boolean' ? settings.quietHours : null}
	changed={engine.writable ? change : undefined}
/>
