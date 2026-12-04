<!-- @harness-tier page -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<script lang="ts">
	import Sidebar from '../../components/shared-primitives/Sidebar.svelte';
	import PhoneTabBar from '../../components/shared-primitives/PhoneTabBar.svelte';
	import HubHomeTopBarStatusChips, {
		type HubHomeTopBarStatusChip
	} from '../../components/planning-collaboration/HubHomeTopBarStatusChips.svelte';
	import HubHomeSummaryTiles from '../../components/planning-collaboration/HubHomeSummaryTiles.svelte';
	import HubHomeWorkLists from '../../components/planning-collaboration/HubHomeWorkLists.svelte';
	import HubHomePageNote from '../../components/planning-collaboration/HubHomePageNote.svelte';

	type Tone = 'default' | 'error' | 'warning' | 'primary' | 'success' | 'info';
	type Row = { title: string; meta: string; status: string; tone: Tone };
	type Panel = { label: string; count: string; actionLabel: string; rows: Row[] };
	type Icon = 'laptop' | 'dot' | 'bell' | 'login';

	const title = 'Hub Home Page';

	let {}: Record<string, never> = $props();

	// Measured height of the docked phone tab bar; 0 when it is hidden (desktop).
	let navHeight = $state(0);

	const row = (title: string, meta: string, status: string, tone: Tone): Row => ({
		title,
		meta,
		status,
		tone
	});
	const panel = (label: string, count: string, actionLabel: string, rows: Row[]): Panel => ({
		label,
		count,
		actionLabel,
		rows
	});
	const chip = (label: string, icon: Icon, error = false, info = false) =>
		({
			label,
			icon: {
				laptop: icon === 'laptop',
				dot: icon === 'dot',
				bell: icon === 'bell',
				login: icon === 'login'
			},
			tone: { error, info }
		}) as HubHomeTopBarStatusChip;
	const tile = (
		label: string,
		value: string,
		caption: string,
		status: boolean,
		alert: boolean,
		tone: Tone = 'default'
	) => ({ label, value, caption, status, alert, tone });

	const sidebarItems = [
		{ label: 'Home', active: true },
		{ label: 'Tasks', count: '3', tone: 'error' },
		{ label: 'Reminders', count: '2', tone: 'primary' },
		{ label: 'Agents' },
		{ label: 'Projects' },
		{ label: 'Scheduled' },
		{ label: 'Plans' }
	];

	const phoneTabs = [
		{ label: 'Home', active: true },
		{ label: 'Tasks', count: '3', tone: 'error' as const },
		{ label: 'Reminders', count: '2', tone: 'primary' as const },
		{ label: 'Agents' },
		{ label: 'More' }
	];

	const phoneActions = [
		{
			label: 'Sessions',
			count: 1,
			badge: 'badge-gold',
			paths: [
				'M4.5 3.5h15a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2h-15a2 2 0 0 1-2-2v-9a2 2 0 0 1 2-2z',
				'M8 21h8M12 16.5V21'
			]
		},
		{
			label: 'Tasks',
			count: 3,
			badge: 'badge-red',
			paths: ['M3.5 4h4v16h-4z', 'M10 4h4v10h-4z', 'M16.5 4h4v13h-4z']
		},
		{
			label: 'Reminders',
			count: 2,
			badge: 'badge-gold',
			paths: ['M6 16V11a6 6 0 0 1 12 0v5l1.5 2h-15z', 'M10 20.5a2 2 0 0 0 4 0']
		},
		{
			label: 'Sign in',
			count: 1,
			badge: 'badge-blue',
			paths: ['M14 4h4a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-4', 'M3 12h11M10 8l4 4-4 4']
		}
	];

	const chips: HubHomeTopBarStatusChip[] = [
		chip('Laptop overloaded', 'laptop'),
		chip('3 need you', 'dot', true),
		chip('2 reminders due', 'bell'),
		chip('1 login needed', 'login', false, true)
	];

	const tiles = [
		tile('Needs you', '3', 'Oldest waiting 40 min', false, true),
		tile('Blocked', '4', '2 waiting on you', true, false, 'warning'),
		tile('In progress', '7', '5 projects', true, false, 'success'),
		tile('Running sessions', '9', 'On 3 computers', false, false),
		tile('Computers', '3', '1 overloaded', true, false, 'primary'),
		tile('Quota', '95%', 'Resets 21:00', false, false)
	];

	const needs = panel('Needs you', '3', 'Open Tasks', [
		row('Approve the Atlas release candidate', 'Atlas · asked 40 min ago', 'Needs you', 'error'),
		row('Pick a name for the Birch beta', 'Birch · asked 12 min ago', 'Needs you', 'error'),
		row('Sign in to the Cedar store account', 'Cedar · asked 5 min ago', 'Needs you', 'error')
	]);

	const blocked = panel('Blocked', '4', 'Open Tasks', [
		row('Ship the Delta importer', 'Delta · waiting on your answer above', 'Blocked', 'warning'),
		row('Publish the Birch beta', 'Birch · waiting on a name', 'Blocked', 'warning'),
		row('Renew the Cedar certificate', 'Cedar · waiting on the store login', 'Blocked', 'warning')
	]);

	const reminders = panel('Reminders due', '2', 'Open Reminders', [
		row('Run the weekly approvals', 'Work · Atlas · Weekly', 'Due now', 'primary'),
		row('Check the Birch payment balance', 'Work · Birch · Daily', 'Due now', 'primary')
	]);

	const computers = panel('Computers', '3', 'Open Computers', [
		row('Laptop', '4 sessions · memory almost full', 'Overloaded', 'primary'),
		row('Studio Mac', '3 sessions', 'Fine', 'success'),
		row('Server', '2 sessions', 'Fine', 'success')
	]);

	const note =
		'Home is the dashboard: each tile opens its page. The board now lives on Tasks, reminders on Reminders and agents on Agents.';
</script>

<svelte:head>
	<title>{title}</title>
</svelte:head>

<hx-div class="home-shell">
	<Sidebar brand="Harness Hub" items={sidebarItems} settings="Settings">
		{#snippet children()}
			<hx-div class="phone-top">
				<hx-div class="phone-actions">
					{#each phoneActions as action (action.label)}
						<hx-span class="phone-action" aria-label="{action.label}, {action.count}">
							<hx-svg
								class="phone-icon"
								viewBox="0 0 24 24"
								fill="none"
								stroke="currentColor"
								stroke-width="2"
								stroke-linecap="round"
								stroke-linejoin="round"
								aria-hidden="true"
							>
								{#each action.paths as d (d)}
									<hx-svg-path {d} />
								{/each}
							</hx-svg>
							<hx-span class="phone-badge {action.badge}">{action.count}</hx-span>
						</hx-span>
					{/each}
				</hx-div>
			</hx-div>
			<HubHomeTopBarStatusChips title="Home" {chips} />
			<hx-div class="content" style:padding-bottom="{navHeight}px">
				<HubHomeSummaryTiles {tiles} />
				<hx-div class="lists">
					<HubHomeWorkLists {needs} {blocked} {reminders} {computers} />
				</hx-div>
				<hx-div class="note">
					<HubHomePageNote text={note} />
				</hx-div>
			</hx-div>
		{/snippet}
	</Sidebar>
</hx-div>

<hx-div class="phone-tabs" bind:offsetHeight={navHeight}>
	<PhoneTabBar items={phoneTabs} />
</hx-div>

<style>
	.phone-tabs,
	.phone-top {
		display: none;
	}
	.content {
		display: flex;
		flex-direction: column;
		min-width: 0;
		padding: 28px 33px 0;
	}
	.lists,
	.note {
		margin-top: 24px;
	}
	.phone-actions {
		display: flex;
		align-items: center;
		gap: 16px;
	}
	.phone-action {
		position: relative;
		display: grid;
		place-items: center;
		width: 28px;
		height: 28px;
		color: var(--hx-color-text-supporting);
	}
	.phone-icon {
		flex: none;
		display: block;
		width: 20px;
		height: 20px;
	}
	.phone-badge {
		position: absolute;
		top: -4px;
		right: -4px;
		display: inline-flex;
		align-items: center;
		justify-content: center;
		min-width: 16px;
		height: 16px;
		padding: 0 4px;
		border-radius: 999px;
		font-size: 10px;
		font-weight: 700;
		line-height: 1;
		box-shadow: 0 0 0 2px var(--hx-color-background);
	}
	.badge-gold {
		background: var(--hx-color-primary);
		color: var(--hx-color-primary-contrast);
	}
	.badge-red {
		background: var(--hx-color-error);
		color: var(--hx-color-on-accent);
	}
	.badge-blue {
		background: var(--hx-color-info);
		color: var(--hx-color-on-accent);
	}
	@media (max-width: 600px) {
		.phone-tabs,
		.phone-top {
			display: block;
		}
		.phone-tabs {
			position: fixed;
			right: 0;
			bottom: 0;
			left: 0;
			z-index: var(--hx-layer-tabbar);
		}
		.content {
			padding: 16px 16px 0;
		}
		.lists {
			margin-top: var(--hx-space-18);
		}
		.note {
			display: none;
		}
		.phone-top {
			position: relative;
			height: 0;
		}
		.phone-actions {
			position: absolute;
			top: 13px;
			right: 16px;
		}
		.home-shell :global(.sidebar-shell) {
			padding: 0;
			border-bottom: 0;
		}
		.home-shell :global(.sidebar) {
			display: none;
		}
	}
</style>
