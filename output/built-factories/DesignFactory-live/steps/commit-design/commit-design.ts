function fail(code: string, message: string): never {
  const e = new Error(message) as Error & { code: string };
  e.code = code;
  throw e;
}

function normalize(p: string): string {
  let s = p.replace(/\\/g, "/").trim();
  while (s.startsWith("./")) s = s.slice(2);
  return s;
}

type GitRunner = (args: string[]) => Promise<string> | string;

function builtin(name: string): any {
  const proc: any = (globalThis as any).process;
  if (proc && typeof proc.getBuiltinModule === "function") return proc.getBuiltinModule(name);
  return null;
}

function defaultRunner(): GitRunner {
  const cp = builtin("node:child_process");
  if (!cp || typeof cp.execFileSync !== "function") {
    fail("E_COMMIT_FAILED", "git is not available in this runtime");
  }
  return (args: string[]) =>
    String(
      cp.execFileSync("git", args, {
        encoding: "utf8",
        stdio: ["ignore", "pipe", "pipe"],
      }),
    );
}

function errText(err: unknown): string {
  const e = err as any;
  const extra = e && e.stderr ? String(e.stderr) : "";
  return `${e?.message ?? String(err)} ${extra}`.trim();
}

export async function executeCommitDesign(
  input: Record<string, unknown>,
): Promise<Record<string, unknown>> {
  const src = (input ?? {}) as Record<string, unknown>;
  const names = ["factory.json", "sheet.png"];
  for (const n of names) {
    const v = src[n];
    if (v === undefined || v === null || (typeof v === "string" && v.trim() === "")) {
      fail("E_COMMIT_FAILED", `missing required input: ${n}`);
    }
  }

  const injected = typeof src.git === "function";
  const run: GitRunner = injected ? (src.git as GitRunner) : defaultRunner();
  const fs = injected ? null : builtin("node:fs");

  const message =
    typeof src.message === "string"
      ? (src.message as string)
      : "Add factory design: factory.json and sheet.png";

  // The files that may be committed are fixed by contract.
  const allowed = new Set(names);

  // Determine what is staged.
  let staged: string[];
  if (Array.isArray(src.staged)) {
    staged = (src.staged as unknown[]).map((s) => normalize(String(s)));
  } else {
    try {
      const out = String(await run(["diff", "--cached", "--name-only", "-z"]));
      staged = out.split("\0").map((s) => s.trim()).filter((s) => s.length > 0).map(normalize);
    } catch (err) {
      fail("E_COMMIT_FAILED", `unable to inspect staged files: ${errText(err)}`);
    }
  }

  const unrelated = staged.filter((f) => !allowed.has(f));
  if (unrelated.length > 0) {
    fail("E_UNRELATED_STAGED", `unrelated files staged: ${unrelated.join(", ")}`);
  }

  if (message.trim() === "") {
    fail("E_COMMIT_FAILED", "empty commit message");
  }

  try {
    // Make sure the files exist in the working tree.
    if (fs) {
      for (const n of names) {
        const v = src[n];
        if (fs.existsSync(n)) continue;
        if (typeof v === "string" && fs.existsSync(v) && fs.statSync(v).isFile()) {
          fs.copyFileSync(v, n);
        } else if (typeof v === "string") {
          fs.writeFileSync(n, v);
        } else if (v instanceof Uint8Array) {
          fs.writeFileSync(n, v);
        } else {
          fs.writeFileSync(n, JSON.stringify(v, null, 2));
        }
      }
    }

    await run(["add", "-f", "--", ...names]);

    const args: string[] = [];
    if (!injected) {
      let hasEmail = true;
      try {
        hasEmail = String(await run(["config", "user.email"])).trim() !== "";
      } catch {
        hasEmail = false;
      }
      if (!hasEmail) {
        args.push("-c", "user.name=designfactory", "-c", "user.email=designfactory@example.invalid");
      }
    }
    args.push("commit", "--allow-empty", "-m", message);
    await run(args);

    const head = String(await run(["rev-parse", "HEAD"])).trim();
    if (!head) fail("E_COMMIT_FAILED", "commit produced no hash");
    return { commit: head };
  } catch (err) {
    if ((err as any)?.code === "E_COMMIT_FAILED") throw err;
    fail("E_COMMIT_FAILED", `git commit failed: ${errText(err)}`);
  }
}