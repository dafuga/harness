<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<!-- @harness-uid u_clzjkpcche -->
<script module lang="ts">
	import type { DuetTaskItem } from '../../built/components/tasks-duet/duetTasks.types';
	export const TASK_WINDOW_THRESHOLD = 20;
	export const TASK_WINDOW_MAX = 20;
	const DEF_H = 112;
	const GAP = 9;
	export function computeTaskWindow(
		tasks: readonly DuetTaskItem[],
		heights: Readonly<Record<string, number>>,
		view: { top: number; height: number; bottom?: boolean } | null
	) {
		const n = tasks.length;
		if (n <= TASK_WINDOW_THRESHOLD) return { start: 0, end: n, style: undefined };
		const tops = [0];
		for (let i = 0; i < n; i++) tops.push(tops[i] + (heights[tasks[i].id] || DEF_H) + GAP);
		const total = tops[n] - GAP;
		let [s, e] = [0, 14];
		if (view) {
			const a = Math.max(0, view.top);
			const b = a + Math.max(1, view.height);
			if (view.bottom || b >= total - 2) {
				[s, e] = [n - 1, n];
				const floor = tops[n] - view.height - 2 * (DEF_H + GAP);
				while (s > 0 && n - s < TASK_WINDOW_MAX && tops[s] > floor) s--;
			} else {
				const i0 = tops.findIndex((_, i) => i < n && tops[i + 1] - GAP > a);
				let last = Math.max(0, i0);
				while (last + 1 < n && tops[last + 1] < b) last++;
				s = Math.max(0, i0 - 2);
				e = Math.min(n, s + TASK_WINDOW_MAX, last + 3);
			}
		}
		const bot = Math.round(Math.max(0, total - (tops[e] - GAP)));
		return { start: s, end: e, style: `--tb-top:${Math.round(tops[s])}px;--tb-bottom:${bot}px` };
	}
</script>

<script lang="ts">
	import { tick, untrack } from 'svelte';
	import TaskCard from './TaskCard.svelte';
	import type { filterTaskBoard } from '../../lib/factories/TasksFactory';
	let {
		columns,
		layout = 'board',
		query = '',
		selectedId,
		onOpen,
		onDone,
		onResume
	}: {
		columns: ReturnType<typeof filterTaskBoard>['columns'];
		layout?: 'board' | 'list';
		query?: string;
		selectedId?: string | null;
		onOpen: (task: DuetTaskItem) => void;
		onDone?: (task: DuetTaskItem) => void;
		onResume?: (task: DuetTaskItem) => void;
	} = $props();
	let active = $state('needs');
	const current = $derived(columns.some((c) => c.id === active) ? active : (columns[0]?.id ?? ''));
	let views = $state.raw<Record<string, { top: number; height: number; bottom?: boolean }>>({});
	let heights = $state.raw<Record<string, Record<string, number>>>({ board: {}, list: {} });
	const lists: Record<string, HTMLElement | undefined> = {};
	const widths: Record<string, number> = {};
	const isScroll = (el: HTMLElement) => /(auto|scroll)/.test(getComputedStyle(el).overflowY);
	const scrollerFor = (ul: HTMLElement) => {
		for (let n: HTMLElement | null = ul; n; n = n.parentElement)
			if (isScroll(n) && n.scrollHeight > n.clientHeight + 1) return n;
		return isScroll(ul) ? ul : null;
	};
	function measure(id: string, ul: HTMLElement, rewrap: boolean) {
		const map = { ...heights[layout] };
		let dirty = rewrap;
		for (const el of ul.children) {
			const k = el.getAttribute('data-task-id');
			if (!k) continue;
			if (rewrap) delete map[k];
			const h = el.getBoundingClientRect().height;
			if (h > 0 && Math.abs((map[k] ?? 0) - h) >= 1) {
				map[k] = h;
				dirty = true;
			}
		}
		if (dirty) heights = { ...heights, [layout]: map };
		return dirty;
	}
	async function sync(id: string) {
		const ul = lists[id];
		const sc = ul?.isConnected && ul.getClientRects().length ? scrollerFor(ul) : null;
		if (!ul || !sc) return;
		const w = Math.round(ul.clientWidth);
		const rewrap = Boolean(widths[id] && w && Math.abs(widths[id] - w) >= 2);
		widths[id] = w || widths[id];
		const p = views[id];
		const nearEnd =
			sc.scrollHeight > sc.clientHeight + 1 &&
			sc.scrollTop + sc.clientHeight >= sc.scrollHeight - 4;
		const bottom = nearEnd || (rewrap && Boolean(p?.bottom));
		const top =
			sc === ul
				? ul.scrollTop
				: Math.max(0, sc.getBoundingClientRect().top - ul.getBoundingClientRect().top);
		const next = { top: Math.round(top), height: Math.round(sc.clientHeight || 720), bottom };
		if (!p || p.top !== next.top || p.height !== next.height || p.bottom !== bottom)
			views = { ...views, [id]: next };
		await tick();
		if (ul.isConnected && measure(id, ul, rewrap) && bottom) {
			await tick();
			sc.scrollTop = sc.scrollHeight;
		}
	}
	function bindList(ul: HTMLElement, id: string) {
		lists[id] = ul;
		const run = () => void sync(id);
		const targets = [ul];
		for (let n = ul.parentElement; n; n = n.parentElement) if (isScroll(n)) targets.push(n);
		const ro = new ResizeObserver(run);
		for (const t of targets) {
			t.addEventListener('scroll', run, { passive: true });
			ro.observe(t);
		}
		run();
		return {
			destroy() {
				for (const t of targets) t.removeEventListener('scroll', run);
				ro.disconnect();
				delete lists[id];
			}
		};
	}
	$effect(() => {
		const ids = columns.map((c) => [c.id, c.tasks.length] as const);
		void [current, layout];
		untrack(() => {
			for (const [id, len] of ids)
				if (len <= TASK_WINDOW_THRESHOLD && (views[id]?.top || views[id]?.bottom))
					views = { ...views, [id]: { top: 0, height: views[id].height, bottom: false } };
			void tick().then(() => ids.forEach(([id]) => void sync(id)));
		});
	});
</script>

{#if layout === 'board'}
	<hx-div class="chips only-p" role="group" aria-label="Task columns">
		{#each columns as col (col.id)}
			<hx-button
				type="button"
				class={current === col.id ? 'chip on' : 'chip'}
				aria-pressed={current === col.id}
				onclick={() => (active = col.id)}
				>{col.label} <hx-span class="col-count">{col.tasks.length}</hx-span></hx-button
			>
		{/each}
	</hx-div>
{/if}
<hx-div
	class={layout === 'board' ? 'board' : 'tlist'}
	data-part="TaskBoard"
	data-harness-component="task-board"
>
	{#each columns as col (col.id)}
		{@const win = computeTaskWindow(col.tasks, heights[layout], views[col.id] ?? null)}
		{#if layout === 'board' || col.tasks.length}
			<hx-section class={current === col.id ? 'col cur' : 'col'} aria-label={col.label}>
				<hx-header
					class={layout === 'list' ? 'tlist-head' : undefined}
					>{#if layout === 'board'}<hx-i class={'dot ' + col.tone}></hx-i>{/if}{col.label}<hx-span
						class="n">{col.tasks.length}</hx-span
					></hx-header
				>
				<hx-ul class={win.style ? 'tb-win' : undefined} style={win.style} use:bindList={col.id}>
					{#each col.tasks.slice(win.start, win.end) as task (task.id)}
						<hx-li data-task-id={task.id}
							><TaskCard
								{task}
								layout={layout === 'board' ? 'card' : 'row'}
								selected={task.id === selectedId}
								{onOpen}
								{onDone}
								{onResume}
							/></hx-li
						>
					{:else}
						<hx-li
							><hx-div class="empty"
								>{query.trim()
									? 'No match.'
									: col.id === 'needs'
										? 'Nothing needs you.'
										: 'Empty.'}</hx-div
							></hx-li
						>
					{/each}
				</hx-ul>
			</hx-section>
		{/if}
	{/each}
	{#if layout === 'list' && !columns.some((c) => c.tasks.length)}<hx-div class="empty"
			>No match.</hx-div
		>{/if}
</hx-div>

<style>
	.chips.only-p {
		touch-action: pan-x;
	}
	.chips.only-p .chip {
		display: inline-flex;
		align-items: center;
		gap: var(--hx-space-6);
	}
	.col-count {
		font-variant-numeric: var(--hx-style-numeric-tabular);
	}
	:global(.opus-tasks .tlist) {
		flex: 1;
		min-height: 0;
		display: grid;
		gap: 14px;
		align-content: start;
		overflow-y: auto;
	}
	:global(.opus-tasks .tlist .col) {
		background: var(--surface, var(--raised));
		border: 1px solid var(--line);
		border-radius: 16px;
		padding: 16px;
	}
	:global(.opus-tasks .tlist .tlist-head) {
		display: flex;
		align-items: center;
		text-align: left;
		font-size: 15px;
		font-weight: 700;
		padding-bottom: 10px;
	}
	:global(.opus-tasks .tlist .tlist-head .n) {
		margin-left: auto;
	}
	:global(.opus-tasks .tlist .col hx-ul) {
		display: grid;
		gap: 0;
		margin: 0;
		padding: 0;
		list-style: none;
	}
	@media (max-width: 760px) {
		:global(.opus-tasks .tlist .col) {
			padding: 14px;
		}
	}
</style>
