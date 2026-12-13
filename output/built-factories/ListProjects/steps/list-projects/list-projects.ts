function fail(code: string, message: string): never {
  const error = new Error(message) as Error & { code: string };
  error.code = code;
  throw error;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function projectsFromArray(value: unknown): unknown[] | null {
  if (!Array.isArray(value)) {
    return null;
  }
  const projects: unknown[] = [];
  for (const item of value) {
    if (item !== null && item !== undefined) {
      projects.push(item);
    }
  }
  return projects;
}

function projectsFromIds(value: unknown): unknown[] | null {
  if (!Array.isArray(value)) {
    return null;
  }
  const projects: unknown[] = [];
  for (const item of value) {
    if (typeof item === "string" && item.length > 0) {
      projects.push({ id: item });
    } else if (typeof item === "number" && Number.isFinite(item)) {
      projects.push({ id: String(item) });
    } else if (isRecord(item)) {
      projects.push(item);
    }
  }
  return projects;
}

function extractProjects(input: Record<string, unknown>, actor: unknown): unknown[] {
  let projects: unknown[] = [];
  const fromInput = projectsFromArray(input["projects"]);
  if (fromInput !== null) {
    projects = fromInput;
    return projects;
  }
  if (Array.isArray(actor)) {
    const fromActorArray = projectsFromArray(actor);
    if (fromActorArray !== null) {
      projects = fromActorArray;
      return projects;
    }
  }
  if (isRecord(actor)) {
    const candidates: unknown[] = [
      actor["projects"],
      actor["visibleProjects"],
      actor["accessibleProjects"],
      actor["visible_projects"],
    ];
    for (const candidate of candidates) {
      const found = projectsFromArray(candidate);
      if (found !== null) {
        projects = found;
        return projects;
      }
    }
    const idCandidates: unknown[] = [
      actor["projectIds"],
      actor["visibleProjectIds"],
      actor["accessibleProjectIds"],
      actor["project_ids"],
    ];
    for (const candidate of idCandidates) {
      const found = projectsFromIds(candidate);
      if (found !== null) {
        projects = found;
        return projects;
      }
    }
  }
  projects = [];
  return projects;
}

export async function executeListProjects(input: Record<string, unknown>): Promise<Record<string, unknown>> {
  if (!isRecord(input)) {
    fail("INVALID_REQUEST", "Input must be an object containing actor.");
  }
  const actor: unknown = input["actor"];
  let actorValid = false;
  if (typeof actor === "string") {
    actorValid = actor.trim().length > 0;
  } else if (Array.isArray(actor)) {
    actorValid = true;
  } else if (isRecord(actor)) {
    actorValid = true;
  }
  if (!actorValid) {
    fail("INVALID_REQUEST", "A signed-in actor is required.");
  }
  const projects: unknown[] = extractProjects(input, actor);
  return { projects };
}
