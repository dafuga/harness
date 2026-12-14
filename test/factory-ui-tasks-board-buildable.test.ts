import { describe, expect, test } from 'vitest';
import { normalizeProposalPlan } from '../src/commands/development-tooling/factory-command/uiWiringReplayNormalize';
import { verifyUi } from '../src/commands/development-tooling/factory-command/uiWiringSource';
import type { UiWiringPlan } from '../src/commands/development-tooling/factory-command/uiWiringSource.types';

describe('TasksBoard reuse (TaskCard + AskAnswerForm) & model-free verifyUi proof', () => {
	test('proves normalized TasksBoard plan reusing TaskCard and AskAnswerForm passes verifyUi with 0 issues', () => {
		const raw = {
			target: 'TasksBoard',
			kind: 'component' as const,
			design: [{ viewport: 'desktop' as const, html: '<main><div class="tb-wrap"><div class="tb-cols"><section class="tb-col tb-col--needs"></section><section class="tb-col tb-col--progress"></section></div></div></main>', css: '' }],
			bindings: [],
			inventory: [],
			states: [{ name: 'populated', when: 'Loaded', shows: 'Board', fixtureProps: {} }],
			issues: []
		};
		const { plan } = normalizeProposalPlan(raw);
		const taskCard = `<script lang="ts">
import type { TaskCardProps } from './TaskCard.types';
let { task, ask = null, submitAnswer, openDrawer }: TaskCardProps = $props();
function pick(i: number) { submitAnswer?.(i); }
function reply() { openDrawer?.(ask); }
</script>
<article class="tb-card" data-part="TaskCard" data-field="task">
  <h2>{task.title}</h2>
  {#if ask}
    <p class="tb-question" data-field="ask">{ask.question}</p>
    <div class="tb-opt-grid">
      {#each ask.options as opt, i (opt.label)}
        <button type="button" class="tb-opt" data-action="submitAnswer" onclick={() => pick(i)}>{opt.label}</button>
      {/each}
    </div>
    <button type="button" class="tb-other-btn" data-action="openDrawer" onclick={reply}>Other / reply</button>
  {/if}
</article>
<style>.tb-card{width:100%;box-sizing:border-box;display:flex;flex-direction:column;gap:8px}</style>`;

		const askForm = `<script lang="ts">
import type { AskAnswerFormProps } from './AskAnswerForm.types';
let { question = '', options = [], confirm = null, selected = null, disabled = false, freeText = '', focusFreeText = false, phase = 'idle', onSelect, onFreeTextChange, onSubmit, onConfirm, onCancelConfirm }: AskAnswerFormProps = $props();
function choose(i: number) { onSelect?.(i); }
</script>
<section class="tb-drawer-form" data-part="AskAnswerForm" data-disabled={disabled} data-phase={phase}>
  <p class="tb-drawer-q" data-field="question">{question}</p>
  <div class="tb-drawer-opts" data-field="options" data-selected={selected}>
    {#each options as opt, i (opt.label)}
      <button type="button" class="tb-drawer-opt" data-action="onSelect" onclick={() => choose(i)}>{opt.label}</button>
    {/each}
  </div>
  {#if confirm}
    <div class="tb-confirm-box" data-field="confirm">
      <span>{confirm === 'deploy' ? 'This starts a deploy. Send this answer?' : 'Please confirm this answer.'}</span>
      <button type="button" class="tb-btn-confirm" data-action="onConfirm" onclick={onConfirm}>Confirm</button>
      <button type="button" class="tb-btn-sec" data-action="onCancelConfirm" onclick={onCancelConfirm}>Cancel</button>
    </div>
  {/if}
  <div class="tb-free">
    <textarea id="tb-reply" data-field="freeText" data-focus={focusFreeText} value={freeText} data-action="onFreeTextChange" oninput={onFreeTextChange}></textarea>
    <button type="button" class="tb-btn-primary" data-action="onSubmit" {disabled} onclick={onSubmit}>Send</button>
  </div>
</section>
<style>.tb-drawer-form{width:100%;box-sizing:border-box;display:flex;flex-direction:column;gap:12px}</style>`;

		const board = `<script lang="ts">
import TaskCard from './TaskCard.svelte';
import AskAnswerForm from './AskAnswerForm.svelte';
import type { TasksBoardProps } from './TasksBoard.types';
let { tasks = [], asks = [], columns = [], pendingAnswer = null, cardPhases = {}, unreadable = 0, sampleMode = false, loading = false, loadError = null, closeDrawer, drawerKeydown, undo, showMore, selectTab, onRetry, submitAnswer, openDrawer, onSelect, onFreeTextChange, onSubmit, onConfirm, onCancelConfirm }: TasksBoardProps = $props();
let activeTab = $state('needs-you');
let drawerAsk = $state<unknown | null>(null);
function handleTab(id: string) { activeTab = id; selectTab?.(id); }
function handleClose() { drawerAsk = null; closeDrawer?.(); }
</script>
<div class="tb-wrap" data-part="TasksBoard" data-sample={sampleMode}>
  {#if sampleMode}<div class="tb-banner tb-banner--sample">Sample mode: nothing was sent.</div>{/if}
  {#if loading}
    <div class="tb-banner" data-status="loading" data-field="loading">{loading ? 'Loading tasks…' : ''}</div>
  {:else if loadError}
    <div class="tb-banner tb-banner--error" data-status="error" data-field="loadError"><span>{loadError}</span><button type="button" class="tb-retry" data-action="onRetry" onclick={onRetry}>Try again</button></div>
  {:else}
    <div class="tb-tabs">
      {#each columns as col (col.id)}
        <button type="button" class="tb-tab" data-action="selectTab" aria-selected={activeTab === col.id} onclick={() => handleTab(col.id)}>{col.label}</button>
      {/each}
    </div>
    <div class="tb-cols" data-field="columns">
      {#each columns as col (col.id)}
        <section class="tb-col" aria-label={col.label}>
          <h2>{col.label}</h2>
        </section>
      {/each}
      <section class="tb-col tb-col--needs" data-field="asks">
        {#if unreadable > 0}<div class="tb-unreadable">{unreadable} questions cannot be shown here</div>{/if}
        {#each asks as ask (ask.itemId)}
          <TaskCard task={tasks[0]} {ask} {submitAnswer} {openDrawer} />
        {/each}
      </section>
      <section class="tb-col tb-col--progress" data-field="tasks">
        {#each tasks as task (task.id)}
          <TaskCard {task} {submitAnswer} {openDrawer} />
        {/each}
        <button type="button" class="tb-show-more" data-action="showMore" onclick={showMore}>Show 20 more</button>
      </section>
    </div>
  {/if}
  {#if pendingAnswer}
    <div class="tb-toast" role="status">
      <span>Answer: {pendingAnswer.optionLabel}.</span>
      <button type="button" class="tb-toast-undo" data-action="undo" onclick={undo}>Undo</button>
    </div>
  {/if}
  {#if drawerAsk && cardPhases}
    <section class="tb-drawer" role="dialog" data-action="drawerKeydown" onkeydown={drawerKeydown}>
      <button type="button" class="tb-close" data-action="closeDrawer" onclick={handleClose}>Close</button>
      <AskAnswerForm question={asks[0]?.question ?? ''} options={asks[0]?.options ?? []} confirm={asks[0]?.confirm ?? null} selected={null} disabled={false} freeText="" focusFreeText={true} phase="idle" {onSelect} {onFreeTextChange} {onSubmit} {onConfirm} {onCancelConfirm} />
    </section>
  {/if}
</div>
<style>
.tb-wrap{width:100%;box-sizing:border-box;display:flex;flex-direction:column;gap:16px;padding-bottom:96px}
.tb-cols{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:14px}
@media(max-width:640px){.tb-cols{grid-template-columns:1fr}}
</style>`;

		const bundle = JSON.stringify({
			files: [
				{ path: 'packages/reports/src/built/components/TaskCard.svelte', content: taskCard },
				{ path: 'packages/reports/src/built/components/AskAnswerForm.svelte', content: askForm },
				{ path: 'packages/reports/src/built/components/TasksBoard.svelte', content: board }
			]
		});
		const issues = verifyUi(plan as unknown as UiWiringPlan, bundle);
		expect(issues).toEqual([]);
	});
});
