type Entry = Record<string, unknown>;

function codedError(code: string, message: string): Error {
  const error = new Error(message) as Error & { code: string };
  error.code = code;
  return error;
}

function asEntryArray(value: unknown): Entry[] {
  if (!Array.isArray(value)) return [];
  const entries: Entry[] = [];
  for (const item of value) {
    if (typeof item === "string" && item.trim().length > 0) {
      entries.push({ id: item.trim(), name: item.trim() });
    } else if (item !== null && typeof item === "object") {
      entries.push(item as Entry);
    }
  }
  return entries;
}

function textField(entry: Entry, keys: string[]): string | undefined {
  for (const key of keys) {
    const value = entry[key];
    if (typeof value === "string" && value.trim().length > 0) return value.trim();
  }
  return undefined;
}

function normalise(entry: Entry, fallbackKind: string): Entry {
  const id = textField(entry, ["id", "unitId", "factoryId", "name"]) ?? "";
  return {
    id,
    name: textField(entry, ["name", "title", "id"]) ?? id,
    path: textField(entry, ["path", "location", "file"]) ?? "",
    status: textField(entry, ["status", "state"]) ?? "",
    kind: textField(entry, ["kind", "type", "category"]) ?? fallbackKind,
  };
}

function isActive(entry: Entry): boolean {
  const status = (entry.status ?? "").toLowerCase();
  return status === "" || status === "active" || status === "registered" || status === "enabled";
}

export async function executeResolveUsedByLinks(input: Record<string, unknown>): Promise<Record<string, unknown>> {
  const safeInput: Record<string, unknown> = input !== null && typeof input === "object" ? input : {};

  const registeredRaw = asEntryArray(safeInput["registered-units"]);
  const registeredUnits = registeredRaw.map((entry) => normalise(entry, "unit")).filter((entry) => typeof entry.id === "string" && entry.id.length > 0 && isActive(entry));
  if (registeredUnits.length === 0) {
    throw codedError("NO_REGISTERED_UNITS", "registered-units is empty or missing");
  }

  const factoriesRaw = asEntryArray(safeInput["active-domain-factories-filtered"]);
  const activeFactories = factoriesRaw.map((entry) => normalise(entry, "factory")).filter((entry) => typeof entry.id === "string" && entry.id.length > 0 && isActive(entry));
  if (activeFactories.length === 0) {
    throw codedError("NO_ACTIVE_FACTORIES", "active-domain-factories-filtered is empty or missing");
  }

  const usedByLinks: Entry[] = [];
  for (const unit of registeredUnits) {
    for (const factory of activeFactories) {
      usedByLinks.push({
        id: `${String(factory.id)}->${String(unit.id)}`,
        relation: "used-by",
        type: "used-by",
        from: String(unit.id),
        to: String(factory.id),
        source: String(unit.id),
        target: String(factory.id),
        unitId: String(unit.id),
        unitName: String(unit.name ?? unit.id),
        unitPath: String(unit.path ?? ""),
        factoryId: String(factory.id),
        factoryName: String(factory.name ?? factory.id),
        factoryPath: String(factory.path ?? ""),
        consumerId: String(factory.id),
        consumerKind: String(factory.kind ?? "factory"),
        producerId: String(unit.id),
        producerKind: String(unit.kind ?? "unit"),
        consumer: { id: String(factory.id), name: String(factory.name ?? factory.id), path: String(factory.path ?? ""), kind: String(factory.kind ?? "factory"), status: String(factory.status ?? "active") },
        producer: { id: String(unit.id), name: String(unit.name ?? unit.id), path: String(unit.path ?? ""), kind: String(unit.kind ?? "unit"), status: String(unit.status ?? "registered") },
        resolution: "active-runtime",
      });
    }
  }

  return { "used-by-links": usedByLinks };
}
