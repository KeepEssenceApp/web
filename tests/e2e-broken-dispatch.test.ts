// web#603: the runs of .github/workflows/e2e-broken.yml for one commit, started in their order by
// dev/e2e-broken-dispatch.mjs. What is held here is that tool, without GitHub: `gh` is made up, and so is the
// clock, so a run gets its machines when this file says. The four things the ticket asks: nothing is started
// until the commit's own CI is green, the first list goes alone, a commit and a list have one run, and the receipt
// says which run, who started it and how long it waited and ran. And of the workflow file, what the tool reads in
// it: the name of a run, and the names of its jobs and steps.
// The real runs are on the pull request of web#603: this file is run by the `check` job of ci.yml (`npm test`).
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import { CASES, CI, MOST_FOUND, PLAN, TABLE, TABLE_END, TYPED, WEBKIT, WORKFLOW, argsOf, ciVerdict, gotRunner, read as readRuns, readTitle, send, standingOf, timesOf, titleOf, whoOf } from "../dev/e2e-broken-dispatch.mjs";
import { jobName } from "../dev/e2e-broken.mjs";
import { read } from "./helpers";

const workflow = read(".github/workflows/e2e-broken.yml");
/** The name GitHub gives a run: the workflow's own `run-name`, with what the run is given put in. */
const runName = /^run-name: "(.*)"$/m.exec(workflow)?.[1] ?? "";
const named = (inputs: Record<string, string>) =>
  runName.replace(/\$\{\{ (.*?) \}\}/g, (_, e: string) => {
    if (e === "inputs.sha") return inputs.sha ?? "";
    if (e === "inputs.by") return inputs.by ?? "";
    if (e === "inputs.list || 'a-list-typed-in'") return inputs.list || "a-list-typed-in";
    if (e === "inputs.list_ref && format(' at {0}', inputs.list_ref) || ''") return inputs.list_ref ? ` at ${inputs.list_ref}` : "";
    throw new Error(`run-name has an expression this file does not know: ${e}`);
  });

const REPO = "owner/app";
/** 12-25 03:00:00 in Sydney. */
const T0 = Date.parse("2026-12-24T16:00:00Z");
const hex = (c: string) => c.repeat(40);
/** The commit that is broken, the head of main, and two commits more that have lists. */
const APP = hex("a");
const MAIN = hex("b");
const CHANGED = hex("c");
const SAME = hex("d");
const A = "dev/e2e-broken/own.json";
const B = "dev/e2e-broken/other.json";
const listOf = (...ids: string[]) => JSON.stringify({ samples: ids.map((id) => ({ id, edits: [{ file: "src/a.ts", find: "one", replace: "two" }], specs: ["e2e/a.spec.ts"] })) });
const OWN = listOf("A1", "A2", "A3", "A4");
/** The first list as another commit has it: the same samples by name, one of them broken another way. */
const OWN_CHANGED = OWN.replace('"replace":"two"', '"replace":"three"');
const OTHER = listOf("B1", "B2", "B3", "B4", "B5", "B6", "B7");
const idsOf = (text: string) => (JSON.parse(text) as { samples: { id: string }[] }).samples.map((s) => s.id);
const blobOf = (text: string) => createHash("sha1").update(`blob ${Buffer.byteLength(text)}\0${text}`).digest("hex");
const iso = (t: number) => new Date(t).toISOString().replace(".000Z", "Z");
const urlOf = (id: number) => `https://github.test/${REPO}/actions/runs/${id}`;

/** How a made-up run goes, in milliseconds: left out, as `USUAL`. */
type Going = {
  planWaits?: number;
  planTakes?: number;
  planEnds?: "success" | "failure";
  /** How long the n-th sample's job waits for a machine once the list is read. */
  waits?: (n: number) => number;
  takes?: number;
  /** How a sample's cases end. */
  result?: (id: string) => "success" | "failure";
  /** The moment somebody cancels the run. */
  cancelledAt?: number;
  attempt?: number;
};
type Run = Going & { id: number; title: string; head_sha: string; created: number; ids: string[] };
const USUAL = { planWaits: 60e3, planTakes: 20e3, waits: (n: number) => 30e3 + n * 10e3, takes: 120e3 };

/** The jobs of a made-up run as GitHub would give them at a moment. */
function jobsAt(r: Run, now: number) {
  const g = { ...USUAL, ...r };
  const cut = g.cancelledAt !== undefined && now >= g.cancelledAt ? g.cancelledAt : null;
  const job = (name: string, created: number, started: number, ended: number, step: string, result: string) => {
    if (now < created) return [];
    const got = started <= now && (cut === null || started <= cut);
    const done = got && ended <= now && (cut === null || ended <= cut);
    const dead = !done && cut !== null;
    return [
      {
        name,
        status: done || dead ? "completed" : got ? "in_progress" : "queued",
        conclusion: done ? result : dead ? "cancelled" : null,
        created_at: iso(created),
        // As GitHub has it: a job that never had a machine has its start where it was made, and a machine with no name.
        started_at: iso(got ? started : created),
        completed_at: done ? iso(ended) : dead ? iso(cut as number) : null,
        runner_name: got ? "GitHub Actions 7" : "",
        steps: got ? [{ name: "Set up job", conclusion: "success" }, { name: step, conclusion: done ? result : dead ? "cancelled" : null }] : [],
      },
    ];
  };
  const planStart = r.created + g.planWaits;
  const planEnd = planStart + g.planTakes;
  const plan = job(PLAN, r.created + 2e3, planStart, planEnd, "the list, read", g.planEnds ?? "success");
  if (g.planEnds === "failure" || (cut !== null && cut < planEnd)) return plan;
  const samples = r.ids.flatMap((id, n) => job(jobName(id), planEnd, planEnd + g.waits(n), planEnd + g.waits(n) + g.takes, CASES, g.result?.(id) ?? "success"));
  const last = cut ?? Math.max(...r.ids.map((_, n) => planEnd + g.waits(n) + g.takes));
  // The table is made whatever became of the samples: with one that has no result, its last step is red.
  const tableGoing = { ...r, cancelledAt: undefined };
  const table = now < last ? [] : jobsAtTable(tableGoing, now, last, cut === null ? "success" : "failure");
  return [...plan, ...samples, ...table];
}
function jobsAtTable(r: Run, now: number, from: number, result: string) {
  const started = from + 20e3;
  const ended = started + 15e3;
  const got = started <= now;
  const done = ended <= now;
  return [
    {
      name: TABLE,
      status: done ? "completed" : got ? "in_progress" : "queued",
      conclusion: done ? result : null,
      created_at: iso(from),
      started_at: iso(got ? started : from),
      completed_at: done ? iso(ended) : null,
      runner_name: got ? "GitHub Actions 8" : "",
      steps: got ? [{ name: "Set up job", conclusion: "success" }, { name: TABLE_END, conclusion: done ? result : null }] : [],
    },
  ].map((j) => ({ ...j, run: r.id }));
}
function runAt(r: Run, now: number) {
  const jobs = jobsAt(r, now);
  const plan = jobs.find((j) => j.name === PLAN);
  const table = jobs.find((j) => j.name === TABLE);
  const cancelled = r.cancelledAt !== undefined && now >= r.cancelledAt;
  const over = (plan?.status === "completed" && plan.conclusion !== "success" && !table) || table?.status === "completed";
  const red = cancelled ? "cancelled" : jobs.every((j) => j.conclusion === "success") ? "success" : "failure";
  return {
    id: r.id,
    display_title: r.title,
    head_sha: r.head_sha,
    event: "workflow_dispatch",
    status: over ? "completed" : jobs.some((j) => j.runner_name) ? "in_progress" : "queued",
    conclusion: over ? red : null,
    created_at: iso(r.created),
    run_started_at: iso(r.created),
    run_attempt: r.attempt ?? 1,
    html_url: urlOf(r.id),
  };
}

const ciJob = (name: string, conclusion: string | null = "success") => ({ name, status: conclusion ? "completed" : "in_progress", conclusion, runner_name: "GitHub Actions 1" });
const ciJobs = (...more: ReturnType<typeof ciJob>[]) => [ciJob("check"), ciJob("e2e-today"), ...more];

/** A repository on GitHub, made up, and the `gh` that asks it. */
function world() {
  const w = {
    now: T0,
    /** What the commits have: the commit that is broken has both lists, main has the first as it is there. */
    files: new Map<string, Record<string, string>>([
      [APP, { [A]: OWN, [B]: OTHER }],
      [MAIN, { [A]: OWN }],
      [CHANGED, { [A]: OWN_CHANGED }],
      [SAME, { [A]: OWN }],
    ]),
    refs: new Map<string, string>([
      ["main", MAIN],
      ["ci/a-branch", SAME],
    ]),
    ci: [] as { run: { id: number; event: string; head_sha: string; status: string; conclusion: string | null; html_url: string }; jobs: ReturnType<typeof ciJob>[] }[],
    runs: [] as Run[],
    /** How the runs that are started from here on go. */
    going: {} as Going,
    started: [] as { at: number; ref: string; inputs: Record<string, string> }[],
    asked: [] as string[][],
    said: [] as string[],
    /** What happens while the tool waits: (the moment it is then). */
    meanwhile: (_now: number) => {},
    /** The commit's own CI: one run, green unless said otherwise. */
    addCi(sha: string, { event = "pull_request", conclusion = "success" as string | null, jobs = ciJobs(ciJob(WEBKIT)) } = {}) {
      const id = 500 + w.ci.length;
      w.ci.push({ run: { id, event, head_sha: sha, status: conclusion ? "completed" : "in_progress", conclusion, html_url: urlOf(id) }, jobs });
      return id;
    },
    /** A run that is there already, started `ago` milliseconds before now, with the name given. */
    addRun(title: string, ago: number, more: Partial<Run> = {}) {
      const run = { id: 9000 + w.runs.length, title, head_sha: MAIN, created: w.now - ago, ids: idsOf(OWN), ...more };
      w.runs.push(run);
      return run;
    },
    gh(args: string[]) {
      w.asked.push(args);
      const answer = (body: unknown) => ({ status: 0, stdout: JSON.stringify(body), stderr: "" });
      const no = (code: number, what: string) => ({ status: 1, stdout: "", stderr: `gh: ${what} (HTTP ${code})` });
      if (args[0] === "workflow") {
        const inputs: Record<string, string> = {};
        args.forEach((a, i) => {
          if (a === "-f") inputs[args[i + 1].split("=")[0]] = args[i + 1].slice(args[i + 1].indexOf("=") + 1);
        });
        const ref = args[args.indexOf("--ref") + 1];
        const head = w.refs.get(ref);
        if (args[1] !== "run" || args[2] !== WORKFLOW || args[args.indexOf("--repo") + 1] !== REPO || !head) return no(404, "could not find the workflow");
        if (!inputs.by) return no(422, "Required input 'by' not provided");
        const at = inputs.list_ref ? (w.refs.get(inputs.list_ref) ?? inputs.list_ref) : head;
        w.started.push({ at: w.now, ref, inputs });
        // GitHub has the run a moment after it was asked for.
        w.runs.push({ id: 9000 + w.runs.length, title: named(inputs), head_sha: head, created: w.now + 2e3, ids: idsOf(w.files.get(at)?.[inputs.list] ?? listOf()), ...w.going });
        return { status: 0, stdout: "", stderr: "" };
      }
      if (args[0] !== "api" || args.length !== 2) return no(400, "not a question this GitHub knows");
      const url = new URL(args[1], "https://api.github.test/");
      const q = url.searchParams;
      const path = decodeURIComponent(url.pathname).slice(1);
      if (!path.startsWith(`repos/${REPO}/`)) return no(404, "Not Found");
      const rest = path.slice(`repos/${REPO}/`.length);
      const page = (all: unknown[], key: string) => {
        const n = Number(q.get("page") ?? 1);
        const per = Number(q.get("per_page") ?? 30);
        return answer({ total_count: all.length, [key]: all.slice((n - 1) * per, n * per) });
      };
      let m: RegExpExecArray | null;
      if ((m = /^commits\/(.+)$/.exec(rest))) {
        const sha = w.refs.get(m[1]) ?? (w.files.has(m[1]) ? m[1] : null);
        return sha ? answer({ sha }) : no(422, "No commit found for SHA");
      }
      if ((m = /^contents\/(.+)$/.exec(rest))) {
        const text = w.files.get(q.get("ref") ?? "")?.[m[1]];
        return text === undefined ? no(404, "Not Found") : answer({ type: "file", sha: blobOf(text), content: Buffer.from(text).toString("base64") });
      }
      if (rest === `actions/workflows/${CI}/runs`) return page(w.ci.filter((c) => c.run.head_sha === q.get("head_sha")).map((c) => c.run), "workflow_runs");
      if (rest === `actions/workflows/${WORKFLOW}/runs`) {
        if (q.get("event") !== "workflow_dispatch" || !/^>=\d{4}-\d\d-\d\d$/.test(q.get("created") ?? "")) return no(422, "a search this GitHub does not know");
        const since = Date.parse(`${(q.get("created") ?? "").slice(2)}T00:00:00Z`);
        const found = w.runs.filter((r) => r.created >= since && r.created <= w.now).sort((x, y) => y.created - x.created || y.id - x.id);
        // GitHub gives a search by day its newest thousand and no more.
        return page(found.slice(0, 1000).map((r) => runAt(r, w.now)), "workflow_runs");
      }
      if ((m = /^actions\/runs\/(\d+)(\/jobs)?$/.exec(rest))) {
        const id = Number(m[1]);
        const ci = w.ci.find((c) => c.run.id === id);
        const run = w.runs.find((r) => r.id === id && r.created <= w.now);
        if (ci) return m[2] ? page(ci.jobs, "jobs") : answer(ci.run);
        if (run) return m[2] ? page(jobsAt(run, w.now), "jobs") : answer(runAt(run, w.now));
      }
      return no(404, "Not Found");
    },
    deps() {
      return {
        gh: w.gh,
        now: () => w.now,
        sleep: async (t: number) => {
          w.now += t;
          w.meanwhile(w.now);
        },
        say: (line: string) => void w.said.push(line),
      };
    },
  };
  return w;
}
/** A world whose commit has its CI green. */
const green = () => {
  const w = world();
  w.addCi(APP);
  return w;
};
const ask = (more: object = {}) => ({ sha: APP, by: "Ke 复核", lists: [A], repo: REPO, ...more });
const listsStarted = (w: ReturnType<typeof world>) => w.started.map((s) => s.inputs.list);
const SECOND = "KE coder, thread fab114ad";

describe("1. nothing is started until the commit's own CI is green", () => {
  const refusedWith = async (w: ReturnType<typeof world>) => {
    const done = await send(ask({ lists: [A, B] }), w.deps());
    expect(done.code).toBe(1);
    expect(done.text).toMatch(/^REFUSED: the commit's own CI is not green, so nothing was started for a{40}\.\n/);
    expect(w.started).toEqual([]);
    expect(w.asked.filter((a) => a[0] !== "api")).toEqual([]);
    return done.text;
  };

  it("refuses a commit that has no run of ci.yml", async () => {
    const w = world();
    w.addCi(MAIN);
    expect(await refusedWith(w)).toContain("- no run of ci.yml has this commit as its head\n");
  });

  it("refuses while a run of it is on its way, and names the jobs that are not through", async () => {
    const w = world();
    const id = w.addCi(APP, { conclusion: null, jobs: ciJobs(ciJob(WEBKIT, null)) });
    expect(await refusedWith(w)).toContain(`- run ${id} of ci.yml (pull request) is not over: in progress (${WEBKIT}: in progress)\n`);
  });

  it("refuses a run that is over and red, and one that was cancelled", async () => {
    const w = world();
    const red = w.addCi(APP, { conclusion: "failure", jobs: ciJobs(ciJob(WEBKIT), ciJob("e2e-install", "failure")) });
    const stopped = w.addCi(APP, { event: "workflow_dispatch", conclusion: "cancelled", jobs: ciJobs(ciJob(WEBKIT, "cancelled")) });
    const text = await refusedWith(w);
    expect(text).toContain(`- run ${red} of ci.yml (pull request) is over, not a success: failure (e2e-install: failure)\n`);
    expect(text).toContain(`- run ${stopped} of ci.yml (workflow dispatch) is over, not a success: cancelled (${WEBKIT}: cancelled)\n`);
  });

  it("refuses a green run whose e2e-webkit was passed over: a job that did not run does not make a run red", async () => {
    const w = world();
    const id = w.addCi(APP, { jobs: ciJobs(ciJob(WEBKIT, "skipped")) });
    expect(await refusedWith(w)).toContain(`- run ${id} of ci.yml (pull request): its job ${WEBKIT} is skipped, not a success\n`);
  });

  it("refuses a green run that has no e2e-webkit at all", async () => {
    const w = world();
    const id = w.addCi(APP, { jobs: ciJobs() });
    expect(await refusedWith(w)).toContain(`- run ${id} of ci.yml (pull request) has no job ${WEBKIT}\n`);
  });

  it("wants every run of ci.yml on the commit green, not one of them", async () => {
    const w = green();
    const second = w.addCi(APP, { event: "workflow_dispatch", conclusion: null, jobs: ciJobs(ciJob(WEBKIT, null)) });
    expect(await refusedWith(w)).toContain(`- run ${second} of ci.yml (workflow dispatch) is not over`);
  });

  it("names none of the other jobs: split into more, they are green as a run", async () => {
    const w = world();
    w.addCi(APP, { jobs: ["check", "today-1", "today-2", "today-3", "today-4", "today-5", WEBKIT].map((n) => ciJob(n)) });
    const done = await send(ask(), w.deps());
    expect(done.code).toBe(0);
    expect(listsStarted(w)).toEqual([A]);
  });

  it("says in the receipt which run of CI it saw green", async () => {
    const w = world();
    const id = w.addCi(APP);
    const done = await send(ask(), w.deps());
    expect(done.text).toContain(`- The commit's own CI: run [${id}](${urlOf(id)}) (pull request) a success, \`${WEBKIT}\` a success.\n`);
  });

  it("tells the verdict from the runs and their jobs alone", () => {
    const run = { id: 1, event: "push", status: "completed", conclusion: "success", html_url: "u" };
    expect(ciVerdict([run], () => ciJobs(ciJob(WEBKIT)))).toEqual({ ok: true, lacking: [], seen: [{ id: 1, event: "push", url: "u" }] });
    expect(ciVerdict([run], () => ciJobs(ciJob(WEBKIT, "skipped"))).ok).toBe(false);
    expect(ciVerdict([], () => []).ok).toBe(false);
  });
});

describe("2. the first list goes alone", () => {
  it("starts the others when every sample of the first has a machine, and not before", async () => {
    const w = green();
    const done = await send(ask({ lists: [A, B] }), w.deps());
    expect(done.code).toBe(0);
    expect(listsStarted(w)).toEqual([A, B]);
    // The first is asked for at once. Its run is there 2 s later; the list's job waits 60 s and takes 20 s; the
    // four samples then wait 30, 40, 50 and 60 s: the last has its machine 142 s after the first was asked for.
    expect(w.started[0].at).toBe(T0);
    const lastMachine = T0 + 142e3;
    expect(w.started[1].at).toBeGreaterThanOrEqual(lastMachine);
    // And it was looked at every 15 s: the other list was not left waiting longer than that.
    expect(w.started[1].at).toBeLessThan(lastMachine + 15e3);
    const [first, other] = w.runs;
    expect(Math.max(...jobsAt(first, w.now).filter((j) => j.name.startsWith("broken: ")).map((j) => Date.parse(j.started_at)))).toBe(lastMachine);
    expect(other.created).toBeGreaterThan(lastMachine);
    expect(done.text).toContain("- The order: every sample of the first list had its machine at 12-25 03:02:22; the first of the other lists was triggered at 12-25 03:02:35.\n");
    expect(done.text).toContain(`| \`${A}\` (the first) | [${first.id}](${urlOf(first.id)}) | **started now** | Ke 复核 |`);
    expect(done.text).toContain(`| \`${B}\` | [${other.id}](${urlOf(other.id)}) | **started now** | Ke 复核 |`);
  });

  it("waits for a first list that was there already and is on its way", async () => {
    const w = green();
    await send(ask(), w.deps());
    expect(listsStarted(w)).toEqual([A]);
    const done = await send(ask({ by: SECOND, lists: [A, B] }), w.deps());
    expect(listsStarted(w)).toEqual([A, B]);
    expect(w.started[1].at).toBeGreaterThanOrEqual(T0 + 142e3);
    expect(done.text).toContain("| was there | Ke 复核 |");
    expect(done.text).toContain(`| **started now** | ${SECOND} |`);
  });

  it("starts the others at once when the first list's run is over", async () => {
    const w = green();
    await send(ask(), w.deps());
    w.now += 3600e3;
    const from = w.now;
    await send(ask({ lists: [A, B] }), w.deps());
    expect(w.started.map((s) => s.at)).toEqual([T0, from]);
  });

  it("ends with 3 when the wait runs out, the others not started: the same words again go on from there", async () => {
    const w = green();
    w.going = { waits: () => 40 * 60e3 };
    const first = await send(ask({ lists: [A, B], wait: 5 }), w.deps());
    expect(first.code).toBe(3);
    expect(listsStarted(w)).toEqual([A]);
    expect(first.text).toContain(`NOT YET: after 5 min 0 of 4 samples of the first list have a machine (run ${w.runs[0].id}). The other lists were not started`);
    expect(first.text).toContain(`| \`${B}\` | **no run** | not started yet |`);
    w.now += 3600e3;
    const again = await send(ask({ lists: [A, B], wait: 5 }), w.deps());
    expect(again.code).toBe(0);
    expect(listsStarted(w)).toEqual([A, B]);
  });

  it("starts no other list when the first one's run breaks before its samples run", async () => {
    const w = green();
    w.going = { planEnds: "failure" };
    const done = await send(ask({ lists: [A, B] }), w.deps());
    expect(done.code).toBe(1);
    expect(listsStarted(w)).toEqual([A]);
    expect(done.text).toContain(`STOPPED: the job that reads the first list ended failure (run ${w.runs[0].id}), so the other lists were not started.`);
  });

  it("starts no other list when the first one's run is cancelled with samples that never had a machine", async () => {
    const w = green();
    w.going = { cancelledAt: T0 + 120e3 };
    const done = await send(ask({ lists: [A, B] }), w.deps());
    expect(done.code).toBe(1);
    expect(listsStarted(w)).toEqual([A]);
    expect(done.text).toContain("STOPPED: the run of the first list ended cancelled with 1 of 4 samples on a machine");
  });

  it("asks after the CI once more before the others: red by then, they are not started and the receipt says so", async () => {
    const w = green();
    w.meanwhile = (now) => {
      if (now > T0 + 60e3) Object.assign(w.ci[0].run, { conclusion: "failure" });
    };
    const done = await send(ask({ lists: [A, B] }), w.deps());
    expect(done.code).toBe(1);
    expect(listsStarted(w)).toEqual([A]);
    expect(done.text).toContain("| **started now** | Ke 复核 |");
    expect(done.text).toContain("STOPPED: the commit's own CI is not green any more, so the other lists were not started.\n- run 500 of ci.yml");
  });

  it("starts no list that somebody else started while it waited", async () => {
    const w = green();
    let theirs: Run | null = null;
    w.meanwhile = (now) => {
      if (now > T0 + 60e3) theirs ??= w.addRun(titleOf({ sha: APP, list: B, listRef: APP, by: "somebody else" }), 0, { ids: idsOf(OTHER) });
    };
    const done = await send(ask({ lists: [A, B] }), w.deps());
    expect(done.code).toBe(0);
    expect(listsStarted(w)).toEqual([A]);
    expect(done.text).toContain(`| \`${B}\` | [${theirs!.id}](${urlOf(theirs!.id)}) | was there | somebody else |`);
    // Nothing of the other lists was started here, so there is no order to tell.
    expect(done.text).not.toContain("- The order:");
  });
});

describe("3. a commit and a list have one run", () => {
  it("starts nothing the second time, on its way or over, and names the run that is there and who started it", async () => {
    const w = green();
    const first = await send(ask(), w.deps());
    expect(first.code).toBe(0);
    const { id } = w.runs[0];
    for (const later of [0, 3600e3]) {
      w.now += later;
      const second = await send(ask({ by: SECOND }), w.deps());
      expect(second.code).toBe(0);
      expect(w.started).toHaveLength(1);
      expect(w.runs).toHaveLength(1);
      expect(second.text).toContain(`| \`${A}\` | [${id}](${urlOf(id)}) | was there | Ke 复核 |`);
      expect(second.text).toContain(`- Asked for by: ${SECOND}, `);
      expect(second.text).not.toContain("started now");
    }
  });

  it("takes a run with a red sample as there: every sample has its result", async () => {
    const w = green();
    w.going = { result: (id) => (id === "A2" ? "failure" : "success") };
    await send(ask(), w.deps());
    w.now += 3600e3;
    const second = await send(ask({ by: SECOND }), w.deps());
    expect(w.started).toHaveLength(1);
    expect(second.text).toContain("| was there | Ke 复核 | 12-25 03:00:02 | failure |");
  });

  it("does not take a cancelled run as there: its samples are owed, and are started", async () => {
    const w = green();
    w.going = { cancelledAt: T0 + 130e3 };
    await send(ask(), w.deps());
    w.going = {};
    w.now += 600e3;
    const second = await send(ask({ by: SECOND }), w.deps());
    expect(second.code).toBe(0);
    expect(w.started).toHaveLength(2);
    const [cut, whole] = w.runs;
    expect(second.text).toContain(`| \`${A}\` | [${whole.id}](${urlOf(whole.id)}) | **started now** | ${SECOND} |`);
    expect(second.text).toContain(`- Not taken as there for \`${A}\`: run [${cut.id}](${urlOf(cut.id)}), it ended cancelled with a result for 0 of 4 samples. Its samples were owed.\n`);
  });

  it("does not take a run as there whose list could not be read", async () => {
    const w = green();
    w.going = { planEnds: "failure" };
    await send(ask(), w.deps());
    w.going = {};
    w.now += 600e3;
    await send(ask(), w.deps());
    expect(w.started).toHaveLength(2);
  });

  it("tells a list by its content as well as its path", async () => {
    const title = (listRef: string) => titleOf({ sha: APP, list: A, listRef, by: "somebody else" });
    // The same path read at a commit that has another content: another list, so this one is started. That run is
    // whole, and has the same samples by name: only the content tells the two apart.
    expect(OWN_CHANGED).not.toBe(OWN);
    expect(idsOf(OWN_CHANGED)).toEqual(idsOf(OWN));
    const other = green();
    other.addRun(title(CHANGED), 3600e3);
    const started = await send(ask(), other.deps());
    expect(other.started).toHaveLength(1);
    expect(started.text).not.toContain("Not taken as there");
    // The same path read at another commit that has the same content: the same list.
    const same = green();
    const run = same.addRun(title(SAME), 3600e3);
    const done = await send(ask(), same.deps());
    expect(same.started).toEqual([]);
    expect(done.text).toContain(`[${run.id}](${urlOf(run.id)}) | was there | somebody else |`);
  });

  it("sees a run typed by hand by its name: its list was read where the run was started", async () => {
    const w = green();
    const run = w.addRun(named({ sha: APP, list: A, list_ref: "", by: "typed by hand" }), 3600e3);
    const done = await send(ask(), w.deps());
    expect(w.started).toEqual([]);
    expect(done.text).toContain(`[${run.id}](${urlOf(run.id)}) | was there | typed by hand |`);
  });

  it("cannot tell a run that read its list at a branch's name, says so, and starts the list", async () => {
    const w = green();
    const run = w.addRun(named({ sha: APP, list: A, list_ref: "main", by: "typed by hand" }), 3600e3);
    const done = await send(ask(), w.deps());
    expect(w.started).toHaveLength(1);
    expect(done.text).toContain(`- Not told apart for \`${A}\`: run [${run.id}](${urlOf(run.id)}) read its list at \`main\`, a name and not a commit`);
  });

  it("passes over another commit's run of the list, another list's run for the commit, and runs with no such name", async () => {
    const w = green();
    w.addRun(titleOf({ sha: MAIN, list: A, listRef: APP, by: "somebody else" }), 3600e3);
    w.addRun(titleOf({ sha: APP, list: B, listRef: APP, by: "somebody else" }), 3600e3, { ids: idsOf(OTHER) });
    w.addRun("e2e-broken", 3600e3);
    w.addRun(named({ sha: APP, list: "", list_ref: "", by: "typed by hand" }), 3600e3);
    const done = await send(ask(), w.deps());
    expect(listsStarted(w)).toEqual([A]);
    expect(done.text).toContain("- 2 runs of the last 30 days have no name that tells the commit and the list");
  });

  it("drops no sample: of two lists, the one that has no run is started whole", async () => {
    const w = green();
    w.addRun(titleOf({ sha: APP, list: A, listRef: APP, by: "somebody else" }), 3600e3);
    const done = await send(ask({ lists: [A, B] }), w.deps());
    expect(done.code).toBe(0);
    expect(w.started.map((s) => s.inputs)).toEqual([{ sha: APP, list: B, list_ref: APP, by: "Ke 复核" }]);
    expect(w.runs[1].ids).toEqual(idsOf(OTHER));
    expect(done.text).toMatch(new RegExp(`\\| \`${B}\` \\| \\[\\d+\\]\\(\\S+\\) \\| \\*\\*started now\\*\\* \\| Ke 复核 \\| [^|]+ \\| [^|]+ \\| [^|]+ \\| 7 \\|`));
  });

  it("finds a run on a later page of GitHub's list", async () => {
    const w = green();
    const run = w.addRun(titleOf({ sha: APP, list: A, listRef: APP, by: "somebody else" }), 20 * 86400e3);
    for (let n = 0; n < 250; n++) w.addRun("e2e-broken", 3600e3 + n * 1e3);
    const done = await send(ask(), w.deps());
    expect(w.started).toEqual([]);
    expect(done.text).toContain(`[${run.id}](${urlOf(run.id)}) | was there |`);
    expect(done.text).not.toContain("GitHub gave");
  });

  it("looks 30 days back and no further, and says when GitHub gave it no more than its thousand", async () => {
    const old = green();
    old.addRun(titleOf({ sha: APP, list: A, listRef: APP, by: "somebody else" }), 32 * 86400e3);
    await send(ask(), old.deps());
    expect(old.started).toHaveLength(1);

    const many = green();
    many.addRun(titleOf({ sha: APP, list: A, listRef: APP, by: "somebody else" }), 20 * 86400e3);
    for (let n = 0; n < MOST_FOUND; n++) many.addRun("e2e-broken", 3600e3 + n * 1e3);
    const done = await send(ask(), many.deps());
    expect(many.started).toHaveLength(1);
    expect(done.text).toContain(`- GitHub gave ${MOST_FOUND} runs to the search, which is as many as it gives: runs older than those were not looked at.\n`);
  });

  it("names a run somebody else started in the same moment", async () => {
    const w = green();
    let theirs: Run | null = null;
    w.meanwhile = () => {
      theirs ??= w.addRun(titleOf({ sha: APP, list: A, listRef: APP, by: "somebody else" }), 0);
    };
    const done = await send(ask(), w.deps());
    expect(done.code).toBe(0);
    expect(done.text).toContain(`- \`${A}\` has one run more that is there: [${theirs!.id}](${urlOf(theirs!.id)}).\n`);
  });
});

describe("4. the receipt", () => {
  it("has for each list its run, who started it, the wait of the list's job and the time on machines", async () => {
    const w = green();
    await send(ask({ lists: [A, B] }), w.deps());
    w.now += 3600e3;
    const done = readRuns({ sha: APP, lists: [A, B], repo: REPO }, w.deps());
    expect(done.code).toBe(0);
    const [first, other] = w.runs;
    // The first list: triggered 03:00:02; the list's job waits 60 s and takes 20 s; the samples have their machines
    // 110, 120, 130 and 140 s after the trigger and take 120 s each; the table's job takes 15 s, 20 s after the last
    // sample: 20 + 4 × 120 + 15 s on machines, and 140 + 120 + 20 + 15 s from the trigger to the end.
    expect(done.text).toContain(`| \`${A}\` (the first) | [${first.id}](${urlOf(first.id)}) | was there | Ke 复核 | 12-25 03:00:02 | success | 1 min 00 s | 4 | 2 min 00 s, 2 min 20 s | 2 min 00 s, 2 min 00 s | 8 min 35 s | 4 min 55 s |\n`);
    // The other: seven samples, 110 to 170 s after the trigger.
    expect(done.text).toContain(`| \`${B}\` | [${other.id}](${urlOf(other.id)}) | was there | Ke 复核 | 12-25 03:02:35 | success | 1 min 00 s | 7 | 2 min 20 s, 2 min 50 s | 2 min 00 s, 2 min 00 s | 14 min 35 s | 5 min 25 s |\n`);
    expect(done.text).toContain("nothing was started");
  });

  it("says how its two times are counted, and that who started a run is only what that one said", async () => {
    const w = green();
    const { text } = await send(ask(), w.deps());
    expect(text).toContain(`**The list's job waited** (the plan's wait): from the trigger of the run to the moment its job \`${PLAN}\` had a machine.`);
    expect(text).toContain("**All jobs on machines** (the runner time): for every job of the run that had a machine, from its start to its end, added up");
    expect(text).toContain("**Started by** is what the one who started a run said of itself (`by`). Every run is started as the same account, so it cannot be checked.");
  });

  it("leaves out what a run on its way does not have yet", async () => {
    const w = green();
    const { text } = await send(ask(), w.deps());
    expect(text).toContain("| **started now** | Ke 复核 | 12-25 03:00:02 | queued, 0 of 4 samples on a machine | — | 4 | — | — | — | — |\n");
    w.now = T0 + 130e3;
    expect(readRuns({ sha: APP, lists: [A], repo: REPO }, w.deps()).text).toContain("| in progress, 2 of 4 samples on a machine | 1 min 00 s | 4 | 1 min 50 s, 2 min 00 s | — | — | — |\n");
  });

  it("only reads when it is asked to read, and ends with 1 when a list has no run", async () => {
    const w = green();
    await send(ask(), w.deps());
    const before = w.asked.length;
    const done = readRuns({ sha: APP, lists: [A, B], repo: REPO }, w.deps());
    expect(done.code).toBe(1);
    expect(done.text).toContain(`| \`${B}\` | **no run** |`);
    expect(w.asked.slice(before).every((a) => a[0] === "api" && a.length === 2)).toBe(true);
    expect(w.started).toHaveLength(1);
  });

  it("counts the times from GitHub's record of a run and its jobs", () => {
    const at = (clock: string) => `2026-12-24T${clock}Z`;
    const job = (name: string, started: string, ended: string | null, runner = "GitHub Actions 3") => ({ name, status: ended ? "completed" : runner ? "in_progress" : "queued", conclusion: ended ? "success" : null, started_at: at(started), completed_at: ended ? at(ended) : null, runner_name: runner });
    const run = { status: "completed", conclusion: "success", created_at: at("15:21:02"), run_started_at: at("15:21:02") };
    const jobs = [job(PLAN, "15:33:42", "15:33:53"), job(jobName("W1"), "15:35:44", "15:36:28"), job(jobName("V1"), "15:36:18", "15:37:30"), job(TABLE, "15:38:41", "15:39:00")];
    expect(timesOf(run, jobs, ["W1", "V1"])).toEqual({
      triggered: new Date(at("15:21:02")),
      planWaited: 760,
      samples: 2,
      withRunner: 2,
      lastRunner: new Date(at("15:36:18")),
      sampleWaited: { median: 882, longest: 916 },
      sampleRan: { median: 44, longest: 72 },
      onRunners: 11 + 44 + 72 + 19,
      whole: 1078,
    });
    // A job that waits for a machine has none, whatever GitHub writes as its start; nor has one cancelled before it had one.
    const waiting = [jobs[0], jobs[1], job(jobName("V1"), "15:33:53", null, "")];
    expect(timesOf({ ...run, status: "in_progress", conclusion: null }, waiting, ["W1", "V1"])).toMatchObject({ withRunner: 1, lastRunner: null, onRunners: null, whole: null, sampleRan: { median: null, longest: null } });
    expect(gotRunner({ status: "completed", conclusion: "cancelled", started_at: at("15:33:53"), runner_name: "" })).toBe(false);
    expect(gotRunner({ status: "in_progress", runner_name: "GitHub Actions 3" })).toBe(true);
    expect(gotRunner(undefined)).toBe(false);
  });

  it("takes a run as whole only with a result for every sample and with its table", () => {
    const step = (name: string, conclusion: string | null) => ({ name, conclusion });
    const sample = (id: string, conclusion: string | null) => ({ name: jobName(id), steps: [step(CASES, conclusion)] });
    const table = (conclusion: string | null) => ({ name: TABLE, steps: [step(TABLE_END, conclusion)] });
    const over = { status: "completed", conclusion: "failure" };
    expect(standingOf({ status: "in_progress", conclusion: null }, [], ["S1", "S2"])).toEqual({ there: true, how: "on its way" });
    expect(standingOf(over, [sample("S1", "success"), sample("S2", "failure"), table("failure")], ["S1", "S2"])).toEqual({ there: true, how: "over" });
    expect(standingOf(over, [sample("S1", "success"), sample("S2", "cancelled"), table("failure")], ["S1", "S2"])).toEqual({ there: false, why: "it ended failure with a result for 1 of 2 samples" });
    expect(standingOf(over, [sample("S1", "success"), table("success")], ["S1", "S2"])).toMatchObject({ there: false });
    expect(standingOf(over, [sample("S1", "success"), sample("S2", "success"), table("cancelled")], ["S1", "S2"])).toEqual({ there: false, why: "it ended failure with no table" });
    expect(standingOf(over, [sample("S1", "success"), sample("S2", "skipped")], ["S1", "S2"])).toMatchObject({ there: false });
  });
});

describe("what is asked of it, and what it asks of gh", () => {
  it("gives gh what a run is given as arguments of their own: the workflow of main, the list at its commit, who", async () => {
    const w = green();
    await send(ask({ by: "  Ke 复核 " }), w.deps());
    expect(w.asked.filter((a) => a[0] === "workflow")).toEqual([["workflow", "run", "e2e-broken.yml", "--repo", REPO, "--ref", "main", "-f", `sha=${APP}`, "-f", `list=${A}`, "-f", `list_ref=${APP}`, "-f", "by=Ke 复核"]]);
  });

  it("takes another branch's copy of the workflow, lists read elsewhere, and where the table goes", async () => {
    const w = green();
    w.refs.set("ci/its-own-branch", MAIN);
    await send(ask({ workflowRef: "ci/its-own-branch", listRef: "ci/a-branch", pr: "none" }), w.deps());
    // The list is read at the commit the branch names now: the run is given that commit, not the name.
    expect(w.started).toEqual([{ at: T0, ref: "ci/its-own-branch", inputs: { sha: APP, list: A, list_ref: SAME, pr: "none", by: "Ke 复核" } }]);
  });

  it("starts nothing, and asks GitHub nothing, when what it is asked does not hold", async () => {
    const w = green();
    const wrong: [object, string][] = [
      [{ sha: "abc1234" }, "--sha is to be the full id of a commit"],
      [{ by: "  " }, "--by is to say who starts the runs"],
      [{ by: "!!" }, "--by is to say who starts the runs"],
      [{ by: undefined }, "--by is to say who starts the runs"],
      [{ lists: [] }, "name a list"],
      [{ lists: ["../outside.json"] }, "is not a .json file of the repository"],
      [{ lists: ["dev/e2e-broken/own.txt"] }, "is not a .json file of the repository"],
      [{ lists: [A, A] }, "a list is named twice"],
      [{ pr: "the first" }, "--pr is to be the number of a pull request, or none"],
      [{ workflowRef: "a branch" }, "--workflow-ref is to be a branch"],
      [{ listRef: "-x" }, "--list-ref is to be a branch, a tag or a commit"],
      [{ repo: "app" }, "--repo is to be owner/name"],
    ];
    for (const [more, why] of wrong) {
      const done = await send(ask(more), w.deps());
      expect(done.code, why).toBe(1);
      expect(done.text, why).toMatch(/^REFUSED: nothing was started\.\n/);
      expect(done.text, why).toContain(why);
    }
    expect(w.asked).toEqual([]);
  });

  it("refuses a list the commit does not have, or one that is not a list, before anything is started", async () => {
    const w = green();
    w.files.set(APP, { [A]: OWN, [B]: '{"samples":[]}' });
    const missing = await send(ask({ lists: [A, "dev/e2e-broken/none.json"] }), w.deps());
    expect(missing.code).toBe(1);
    expect(missing.text).toContain(`- dev/e2e-broken/none.json is not a file of ${APP}\n`);
    const empty = await send(ask({ lists: [A, B] }), w.deps());
    expect(empty.text).toContain(`- ${B}: the list has no sample\n`);
    expect(w.started).toEqual([]);
  });

  it("fails, saying so, when a run it started is not among the runs afterwards", async () => {
    const w = green();
    const gh = (args: string[]) => (args[0] === "workflow" ? { status: 0, stdout: "", stderr: "" } : w.gh(args));
    await expect(send(ask(), { ...w.deps(), gh })).rejects.toThrow(`${A} was started, but its run is not among the runs of e2e-broken.yml after 90 s`);
  });

  it("fails with what gh said when gh does not answer", async () => {
    const w = green();
    const gh = (args: string[]) => (args[0] === "workflow" ? { status: 1, stdout: "", stderr: "could not create workflow dispatch event: HTTP 403: Resource not accessible" } : w.gh(args));
    await expect(send(ask(), { ...w.deps(), gh })).rejects.toThrow("gh workflow run did not answer: could not create workflow dispatch event: HTTP 403");
  });

  it("reads who starts the runs as one line that says something", () => {
    expect(whoOf("  Ke 复核 ")).toBe("Ke 复核");
    expect(whoOf("KE coder,  thread   fab114ad")).toBe("KE coder, thread fab114ad");
    expect(whoOf("复核")).toBe("复核");
    for (const nothing of ["", " ", "x", "--", "two\nlines", "x".repeat(81), undefined, null]) expect(whoOf(nothing), String(nothing)).toBeNull();
  });

  it("reads the words of its command", () => {
    expect(argsOf(["--sha", APP, "--by", "Ke 复核", A, "--pr", "none", "--wait", "45", B])).toEqual({ sha: APP, by: "Ke 复核", pr: "none", wait: 45, lists: [A, B] });
    expect(argsOf(["--list-ref", "main", "--workflow-ref", "ci/x", "--repo", REPO, "--receipt", "out.md"])).toEqual({ listRef: "main", workflowRef: "ci/x", repo: REPO, receipt: "out.md", lists: [] });
    expect(() => argsOf(["--force", "yes"])).toThrow("--force is not a word of this command");
    expect(() => argsOf(["--sha"])).toThrow("--sha is not a word of this command, or has nothing after it");
    expect(() => argsOf(["--wait", "soon"])).toThrow("--wait is to be a number of minutes");
  });
});

describe("the workflow, as the tool reads it", () => {
  it("puts the commit, the list and who starts it into the name of a run, as the tool writes and reads it", () => {
    expect(runName).not.toBe("");
    const by = "KE coder, thread fab114ad";
    expect(named({ sha: APP, list: A, list_ref: SAME, by })).toBe(titleOf({ sha: APP, list: A, listRef: SAME, by }));
    expect(named({ sha: APP, list: A, list_ref: "", by })).toBe(titleOf({ sha: APP, list: A, listRef: "", by }));
    expect(named({ sha: APP, list: "", list_ref: "", by })).toBe(titleOf({ sha: APP, list: "", listRef: "", by }));
    expect(readTitle(named({ sha: APP, list: A, list_ref: SAME, by }))).toEqual({ sha: APP, list: A, listRef: SAME, by });
    expect(readTitle(named({ sha: APP, list: A, list_ref: "", by: "somebody at home by the sea" }))).toEqual({ sha: APP, list: A, listRef: "", by: "somebody at home by the sea" });
    expect(readTitle(named({ sha: APP, list: "", list_ref: "", by }))).toEqual({ sha: APP, list: null, listRef: "", by });
    expect(named({ sha: APP, list: "", list_ref: "", by })).toContain(` ${TYPED} `);
    for (const other of ["e2e-broken", "", `broken ${APP}`, `broken abc ${A} by x`, undefined, 7]) expect(readTitle(other)).toBeNull();
  });

  it("asks who starts a run: it cannot be left out", () => {
    const on = workflow.slice(workflow.indexOf("\non:\n"), workflow.indexOf("\npermissions:\n"));
    expect(on).toMatch(/\n {6}by:\n {8}description: .+\n {8}required: true\n {8}type: string\n/);
    expect(workflow).toContain("          BY: ${{ inputs.by }}\n");
  });

  it("refuses, in its first step, a run that says nothing of who starts it", () => {
    const script = [...workflow.matchAll(/^ {8}run: \|\n((?: {10}.*\n|\n)+)/gm)].map((m) => m[1].replace(/^ {10}/gm, "")).find((s) => s.includes('"$BY"'));
    expect(script).toBeDefined();
    const typed = (by: string, more: object = {}) => spawnSync("bash", ["-c", script as string], { encoding: "utf8", env: { PATH: process.env.PATH ?? "", SHA: APP, LIST: A, LIST_JSON: "", PR: "", BY: by, ...more } });
    for (const by of ["Ke 复核", "KE coder, thread fab114ad", "复核"]) expect(typed(by).status, by).toBe(0);
    for (const by of ["", "   ", "two\nlines", "x".repeat(241)]) {
      const done = typed(by);
      expect(done.status, JSON.stringify(by)).toBe(1);
      expect(done.stdout).toBe("::error::by is to say who starts the run, in a line\n");
    }
    // The rest of what was typed is looked at as before.
    expect(typed("Ke 复核", { SHA: "abc" }).stdout).toContain("::error::sha is to be the full id of a commit");
  });

  it("has the names the tool finds jobs and steps by", () => {
    expect(workflow).toContain(`\n  plan:\n    name: ${PLAN}\n`);
    expect(workflow).toMatch(/\n {2}sample:\n(?: {4}#.*\n)* {4}name: "broken: \$\{\{ matrix\.id \}\}"\n/);
    expect(jobName("W1")).toBe("broken: W1");
    expect(workflow).toContain(`\n      - name: ${CASES}\n`);
    expect(workflow).toContain(`\n  report:\n    name: ${TABLE}\n`);
    expect(workflow).toContain(`\n      - name: ${TABLE_END}\n`);
    // The table's job runs whatever became of the samples, and its last step is the last of the run.
    expect(workflow.trimEnd().lastIndexOf("\n      - name: ")).toBe(workflow.indexOf(`\n      - name: ${TABLE_END}\n`));
  });

  it("tells in its head how a run is started: with the tool, not by typing", () => {
    expect(workflow).toContain("#   node dev/e2e-broken-dispatch.mjs send --sha <40 hex digits> --by \"<who>\" dev/e2e-broken/web-548.json\n");
    expect(workflow).not.toMatch(/^#\s+gh workflow run /m);
    expect(read("docs/e2e-broken.md")).toContain("node dev/e2e-broken-dispatch.mjs send");
  });
});
