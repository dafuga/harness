<script lang="ts">
  let { tasks = [], visibleCountInWords = "" }: { tasks: { id: string; project: string; status: string; title: string; highlighted: boolean; iconKind: string }[]; visibleCountInWords: string } = $props();
</script>

<section class="tasks" data-part="tasks-heading-and-scope">
  <header class="heading">
    <h1>Tasks</h1>
    <p>{visibleCountInWords || tasks.length} {tasks.length === 1 ? 'task' : 'tasks'} across your workspaces.</p>
  </header>

  {#if tasks.length}
    <ul class="grid" aria-label="Tasks">
      {#each tasks as row (row.id)}
        <li>
          <article class:highlighted={row.highlighted} class="card">
            <div class="identity">
              <span class="icon" aria-hidden="true">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
                  {#if row.iconKind === 'document'}
                    <path d="M5 4h14v16H5z M8 8h8 M8 11h8 M8 14h5" />
                  {:else if row.iconKind === 'calendar'}
                    <path d="M5 5h14v15H5z M8 3v4 M16 3v4 M5 9h14 M8 12h3 M8 15h5" />
                  {:else if row.iconKind === 'house'}
                    <path d="M3 10l9-7 9 7 M5 9v11h14V9 M9 20v-7h6v7" />
                  {:else if row.iconKind === 'wheel'}
                    <circle cx="12" cy="12" r="8" /><circle cx="12" cy="12" r="3" /><path d="M12 2v7 M12 15v7 M2 12h7 M15 12h7 M5 5l5 5 M14 14l5 5 M19 5l-5 5 M10 14l-5 5" />
                  {:else}
                    <circle cx="12" cy="12" r="8" /><path d="M8 12h8 M12 8v8" />
                  {/if}
                </svg>
              </span>
              <div class="identity-text"><div class="project">{row.project}</div><div class="status">{row.status}</div></div>
            </div>
            <div class="card-bottom">
              <h2>{row.title}</h2>
              <button type="button" data-task-id={row.id}>Open task →</button>
            </div>
          </article>
        </li>
      {/each}
    </ul>
  {:else}
    <p class="empty">No tasks in this scope.</p>
  {/if}
</section>

<style>
  .tasks { width: 100%; padding: 0; color: #101f2e; background: #f2efe3; font-family: Inter, system-ui, sans-serif; }
  .heading h1 { margin: 0; font-size: clamp(2rem, 3.2vw, 3rem); line-height: 1.1; letter-spacing: -.04em; }
  .heading p { margin: 10px 0 0; color: #405063; font-size: 1rem; }
  .grid { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 20px; list-style: none; padding: 0; margin: 116px 0 0; }
  .grid li { min-width: 0; }
  .card { box-sizing: border-box; display: flex; flex-direction: column; justify-content: space-between; gap: 16px; width: 100%; aspect-ratio: 1; min-width: 0; padding: 24px; border: 1px solid #cfd7e0; border-radius: 20px; background: #f8fafb; }
  .grid li:nth-child(4n + 2) .card { background: #f0f3f9; }
  .grid li:nth-child(4n + 4) .card { background: #e9ebef; }
  .card.highlighted { border-color: #efbd32; border-top-width: 4px; padding-top: 21px; background: linear-gradient(180deg, #f8edc9 0%, #f8fafb 52%); }
  .identity { display: flex; align-items: flex-start; gap: 12px; min-width: 0; }
  .icon { display: grid; flex: 0 0 38px; width: 38px; height: 38px; place-items: center; border: 1px solid #cfd7e0; border-radius: 12px; background: #e2e7ed; color: #344557; }
  .highlighted .icon { background: #fff; border-color: #efbd32; }
  .icon svg { width: 19px; height: 19px; }
  .identity-text { min-width: 0; }
  .project { font-size: 1rem; font-weight: 650; overflow-wrap: anywhere; }
  .status { margin-top: 2px; color: #596879; font-size: .8rem; overflow-wrap: anywhere; }
  .highlighted .status { color: #765400; }
  .card-bottom h2 { margin: 0 0 18px; font-size: clamp(1rem, 1.55vw, 1.5rem); line-height: 1.15; letter-spacing: -.035em; overflow-wrap: anywhere; }
  button { min-height: 44px; padding: 0 16px; border: 1px solid #aab7c5; border-radius: 999px; background: #f8fafb; color: #101f2e; font: 600 .875rem Inter, system-ui, sans-serif; cursor: pointer; }
  .highlighted button { border-color: #f6c334; background: #f6c334; }
  button:focus-visible { outline: 3px solid #1b647a; outline-offset: 3px; }
  .empty { margin: 116px 0 0; color: #405063; }
  @media (max-width: 1000px) { .grid { grid-template-columns: repeat(2, minmax(0, 1fr)); margin-top: 80px; } .empty { margin-top: 80px; } }
  @media (max-width: 520px) { .grid { gap: 12px; margin-top: 64px; } .empty { margin-top: 64px; } .card { padding: 12px; border-radius: 14px; gap: 8px; } .card.highlighted { padding-top: 9px; } .identity { gap: 7px; } .icon { flex-basis: 28px; width: 28px; height: 28px; border-radius: 8px; } .icon svg { width: 15px; height: 15px; } .project { font-size: .75rem; } .status { font-size: .65rem; } .card-bottom h2 { margin-bottom: 8px; font-size: .85rem; } button { min-height: 36px; padding: 0 10px; font-size: .7rem; } }
</style>