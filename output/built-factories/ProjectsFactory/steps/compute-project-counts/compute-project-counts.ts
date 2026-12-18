export async function executeComputeProjectCounts(input: Record<string, unknown>): Promise<Record<string, unknown>> {
  function fail(code: string, message: string): Error {
    const e = new Error(message) as Error & { code: string };
    e.code = code;
    return e;
  }
  function isObj(v: unknown): v is Record<string, unknown> {
    return typeof v === 'object' && v !== null && !Array.isArray(v);
  }
  function num(v: unknown): number | null {
    return typeof v === 'number' && Number.isFinite(v) ? v : null;
  }
  function countValue(v: unknown): number | null {
    if (typeof v === 'number' && Number.isFinite(v)) return Math.max(0, Math.floor(v));
    if (Array.isArray(v)) return v.length;
    if (isObj(v) && typeof v.count === 'number') return Math.max(0, Math.floor(v.count));
    return null;
  }
  function lookupCount(rec: Record<string, unknown>, names: string[]): number {
    const containers: Record<string, unknown>[] = [rec];
    for (const k of ['counts', 'metrics', 'summary', 'stats', 'totals']) {
      if (isObj(rec[k])) containers.push(rec[k] as Record<string, unknown>);
    }
    for (const c of containers) {
      for (const n of names) {
        const got = countValue(c[n]);
        if (got !== null) return got;
      }
    }
    return 0;
  }
  function tasksCount(rec: Record<string, unknown>): number {
    const containers: Record<string, unknown>[] = [rec];
    for (const k of ['counts', 'metrics', 'summary', 'stats', 'totals']) {
      if (isObj(rec[k])) containers.push(rec[k] as Record<string, unknown>);
    }
    for (const c of containers) {
      if (Array.isArray(c.activeTasks)) return countValue(c.activeTasks) ?? 0;
      if (Array.isArray(c.tasks)) {
        const tasks = c.tasks as unknown[];
        const active = tasks.filter((t) => {
          if (!isObj(t)) return true;
          const s = String(t.status ?? '').toLowerCase();
          return !['done', 'completed', 'complete', 'closed', 'cancelled', 'canceled'].includes(s);
        });
        return active.length;
      }
    }
    return lookupCount(rec, ['activeTasks', 'activeTaskCount', 'active_tasks', 'openTasks', 'openTaskCount', 'taskCount', 'tasksCount', 'tasks_count']);
  }
  function filesCount(rec: Record<string, unknown>, segment: string): number | null {
    const lists: unknown[] = [];
    for (const k of ['files', 'paths', 'entries', 'tree']) {
      if (Array.isArray(rec[k])) lists.push(rec[k]);
    }
    if (!lists.length) return null;
    let n = 0;
    for (const l of lists as unknown[][]) {
      for (const item of l) {
        const p = typeof item === 'string' ? item : isObj(item) ? String(item.path ?? item.name ?? '') : '';
        const parts = p.toLowerCase().split('/');
        if (parts.includes(segment) || parts.includes(segment + 's')) n++;
      }
    }
    return n;
  }
  const projectsRaw = (input ?? {})['project-records'];
  if (!Array.isArray(projectsRaw) || projectsRaw.length === 0) {
    throw fail('NO_PROJECTS', 'NO_PROJECTS: project-records is missing or empty');
  }
  const repoStatusRaw = (input ?? {})['repository-status'];
  if (!isObj(repoStatusRaw)) {
    throw fail('OFFLINE', 'OFFLINE: repository-status is missing');
  }
  const rs = repoStatusRaw;
  const statusStr = typeof rs.status === 'string' ? rs.status.toLowerCase() : '';
  if (statusStr && !['ok', 'success', 'ready', 'online'].includes(statusStr)) {
    throw fail('OFFLINE', 'OFFLINE: repository-status is not ok');
  }
  const reposRaw = Array.isArray(rs.repositories) ? (rs.repositories as unknown[]) : [];
  if (!reposRaw.length && statusStr === 'offline') throw fail('OFFLINE', 'OFFLINE: no repositories available');
  const repoByProject = new Map<string, Record<string, unknown>>();
  const repoByName = new Map<string, Record<string, unknown>>();
  for (const r of reposRaw) {
    if (!isObj(r)) continue;
    if (typeof r.projectId === 'string') repoByProject.set(r.projectId, r);
    if (typeof r.id === 'string') repoByProject.set(r.id, r);
    if (typeof r.repository === 'string') repoByName.set(r.repository, r);
    if (typeof r.name === 'string') repoByName.set(r.name, r);
  }
  const results = projectsRaw.map((p) => {
    const rec: Record<string, unknown> = isObj(p) ? p : {};
    const id = String(rec.id ?? rec.projectId ?? '');
    const name = typeof rec.name === 'string' ? rec.name : id;
    const repository = typeof rec.repository === 'string' ? String(rec.repository) : '';
    const branch = typeof rec.branch === 'string' ? String(rec.branch) : '';
    const repo = (id && repoByProject.get(id)) || (repository && repoByName.get(repository)) || undefined;
    const pick = (projectNames: string[], repoNames: string[], segment?: string): number => {
      const a = lookupCount(rec, projectNames);
      if (a > 0) return a;
      if (repo) {
        const b = lookupCount(repo, repoNames);
        if (b > 0) return b;
        if (segment) {
          const f1 = filesCount(rec, segment) ?? 0;
          const f2 = filesCount(repo, segment) ?? 0;
          if (f1 || f2) return Math.max(f1, f2);
        }
      } else if (segment) {
        const f1 = filesCount(rec, segment) ?? 0;
        if (f1) return f1;
      }
      return a;
    };
    const pages = pick(['pages', 'pageCount', 'pagesCount', 'pages_count', 'page_count'], ['pages', 'pageCount', 'pagesCount', 'pages_count', 'page_count'], 'page');
    const components = pick(['components', 'componentCount', 'componentsCount', 'components_count', 'component_count'], ['components', 'componentCount', 'componentsCount', 'components_count', 'component_count'], 'component');
    const factories = pick(['factories', 'factoryCount', 'factoriesCount', 'factories_count', 'factory_count'], ['factories', 'factoryCount', 'factoriesCount', 'factories_count', 'factory_count'], 'factory');
    let activeTasks = tasksCount(rec);
    if (activeTasks === 0 && repo) activeTasks = tasksCount(repo);
    const counts = { pages, components, factories, activeTasks };
    return {
      id,
      projectId: id,
      name,
      status: typeof rec.status === 'string' ? rec.status : 'active',
      repository,
      branch,
      repositoryStatus: repo && typeof repo.status === 'string' ? repo.status : statusStr || 'ok',
      pages,
      components,
      factories,
      activeTasks,
      counts,
    };
  });
  if (!results.length) throw fail('NO_PROJECTS', 'NO_PROJECTS: no projects to count');
  return { 'project-counts': results };
}
