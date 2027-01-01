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
import {
  CASES,
  CI,
  LISTS,
  MARK,
  MOST_FOUND,
  MOST_TYPED,
  PLAN,
  RESULTS,
  SHORT,
  TABLE,
  TABLE_END,
  TYPED,
  WEBKIT,
  WORKFLOW,
  argsOf,
  ciVerdict,
  gotRunner,
  LATE,
  besideOf,
  jobsAreOf,
  partsOf,
  ranText,
  ranTwice,
  readWaits,
  waits as waitsOfRuns,
  waitsOf,
  waitsText,
  read as readRuns,
  readTitle,
  sampleJobsOf,
  send,
  shortBatchOf,
  standingOf,
  timesOf,
  titleOf,
  whoOf,
} from "../dev/e2e-broken-dispatch.mjs";
import { groupName, jobName, jobsOf, readList } from "../dev/e2e-broken.mjs";
import { read, walk } from "./helpers";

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
/** What the samples of `listOf` change and run, as a commit that they fit has it (web#859). */
const FITS = { "src/a.ts": "one\n", "e2e/a.spec.ts": "// cases\n" };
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
  /**
   * A run of a copy of the workflow from before web#722: a job for every sample whatever the list, and a table
   * whose job has no step that says whether every sample has its result.
   */
  old?: boolean;
};
/** `parts`: the jobs of the samples, each with the samples it runs; left out, a job for every sample. */
type Run = Going & { id: number; title: string; head_sha: string; created: number; ids: string[]; parts?: { name: string; ids: string[] }[] };
/** The jobs of a list's samples as the workflow's own tool lays them out; nothing for a list it does not read. */
const laidOut = (text: string) => {
  try {
    return jobsOf(readList(text)).map(({ name, ids }: { name: string; ids: string[] }) => ({ name, ids }));
  } catch {
    return undefined;
  }
};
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
  // A job of several samples runs them one after another, and is red when one of them did not come out as expected.
  const parts = g.old || !r.parts ? r.ids.map((id) => ({ name: jobName(id), ids: [id] })) : r.parts;
  const ends = (n: number) => planEnd + g.waits(n) + g.takes * parts[n].ids.length;
  const samples = parts.flatMap((part, n) => job(part.name, planEnd, planEnd + g.waits(n), ends(n), CASES, part.ids.every((id) => (g.result?.(id) ?? "success") === "success") ? "success" : "failure"));
  const last = cut ?? Math.max(...parts.map((_, n) => ends(n)));
  // The table is made whatever became of the samples. With a sample that has no result the step that says so is
  // red and the one after it is passed over; a copy of the workflow from before web#722 has only its last step, red.
  const tableGoing = { ...r, cancelledAt: undefined };
  const table = now < last ? [] : jobsAtTable(tableGoing, now, last, cut === null ? "success" : "failure", g.old ? null : cut === null || parts.every((_, n) => ends(n) <= cut));
  return [...plan, ...samples, ...table];
}
function jobsAtTable(r: Run, now: number, from: number, result: string, whole: boolean | null) {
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
      steps: got ? [{ name: "Set up job", conclusion: "success" }, ...(whole === null ? [] : [{ name: RESULTS, conclusion: done ? (whole ? "success" : "failure") : null }]), { name: TABLE_END, conclusion: done ? (whole === false ? "skipped" : result) : null }] : [],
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
        // A list typed in (`list_json`) is the list of the run; with a file named as well, or neither, the job that reads the list says no.
        const text = inputs.list_json || (w.files.get(at)?.[inputs.list] ?? listOf());
        w.runs.push({ id: 9000 + w.runs.length, title: named(inputs), head_sha: head, created: w.now + 2e3, ids: idsOf(text), parts: laidOut(text), ...w.going, ...(Boolean(inputs.list) === Boolean(inputs.list_json) ? { planEnds: "failure" as const } : {}) });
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
        // A commit of this world has, beside what a case gives it, the two files the samples of `listOf` change and run.
        const given = w.files.get(q.get("ref") ?? "");
        const has: Record<string, string> = given ? { ...FITS, ...given } : {};
        const at = m[1];
        const text = has[at];
        if (text !== undefined) return answer({ type: "file", sha: blobOf(text), content: Buffer.from(text).toString("base64") });
        // A directory: what is in it, a file with its blob and a directory by its name, and no content.
        const inside = [...new Set(Object.keys(has).filter((f) => f.startsWith(`${at}/`)).map((f) => f.slice(at.length + 1).split("/")[0]))];
        if (!inside.length) return no(404, "Not Found");
        return answer(inside.map((name) => (has[`${at}/${name}`] === undefined ? { type: "dir", name, path: `${at}/${name}`, sha: hex("e") } : { type: "file", name, path: `${at}/${name}`, sha: blobOf(has[`${at}/${name}`]) })));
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
    expect(second.text).toContain(`- Not taken as there for \`${A}\`: run [${cut.id}](${urlOf(cut.id)}), it ended cancelled with a sample that has no result (its table says which). Its samples were owed.\n`);
  });

  it("reads a run of a copy of the workflow from before web#722 as it did: by each sample's own job", async () => {
    // Cancelled before a sample had its result: owed, and the receipt counts the results as it did.
    const w = green();
    w.going = { old: true, cancelledAt: T0 + 130e3 };
    await send(ask(), w.deps());
    w.going = {};
    w.now += 600e3;
    const second = await send(ask({ by: SECOND }), w.deps());
    expect(w.started).toHaveLength(2);
    expect(second.text).toContain(`- Not taken as there for \`${A}\`: run [${w.runs[0].id}](${urlOf(w.runs[0].id)}), it ended cancelled with a result for 0 of 4 samples. Its samples were owed.\n`);
    // Whole, with a red sample: there, and nothing is started for its list.
    const whole = green();
    whole.going = { old: true, result: (id) => (id === "A2" ? "failure" : "success") };
    await send(ask(), whole.deps());
    expect(jobsAt(whole.runs[0], whole.now + 3600e3).find((j) => j.name === TABLE)?.steps.map((s) => s.name)).toEqual(["Set up job", TABLE_END]);
    whole.now += 3600e3;
    const again = await send(ask({ by: SECOND }), whole.deps());
    expect(whole.started).toHaveLength(1);
    expect(again.text).toContain("| was there | Ke 复核 | 12-25 03:00:02 | failure |");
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
      grouped: false,
      sampleJobs: 2,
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
    // The name of a job of the samples is made by the workflow's own tool, in the job that reads the list.
    expect(workflow).toMatch(/\n {2}sample:\n(?: {4}#.*\n)* {4}name: "\$\{\{ matrix\.name \}\}"\n/);
    expect(jobName("W1")).toBe("broken: W1");
    expect(workflow).toContain(`\n      - name: ${CASES}\n`);
    expect(workflow).toContain(`\n  report:\n    name: ${TABLE}\n`);
    expect(workflow).toContain(`\n      - name: ${RESULTS}\n`);
    expect(workflow).toContain(`\n      - name: ${TABLE_END}\n`);
    // The table's job runs whatever became of the samples, and its last step is the last of the run.
    expect(workflow.trimEnd().lastIndexOf("\n      - name: ")).toBe(workflow.indexOf(`\n      - name: ${TABLE_END}\n`));
    // The step before it is the one that is red when a sample left no result, and only then: 2 is what the
    // tool ends with for that, and the last step passes on whatever it ended with.
    const steps = [...workflow.matchAll(/\n {6}- name: (.+)\n/g)].map((m) => m[1]);
    expect(steps.slice(-2)).toEqual([RESULTS, TABLE_END]);
    const last = workflow.slice(workflow.indexOf(`\n      - name: ${RESULTS}\n`));
    expect(last).toContain('        run: |\n          if [ "$CODE" = 2 ]; then exit 1; fi\n');
    expect(last.trimEnd().endsWith('        run: exit "$CODE"')).toBe(true);
    expect(last.match(/CODE: \$\{\{ steps\.table\.outputs\.code \}\}/g)).toHaveLength(2);
  });

  it("tells in its head how a run is started: with the tool, not by typing", () => {
    expect(workflow).toContain("#   node dev/e2e-broken-dispatch.mjs send --sha <40 hex digits> --by \"<who>\" dev/e2e-broken/web-548.json\n");
    expect(workflow).not.toMatch(/^#\s+gh workflow run /m);
    expect(read("docs/e2e-broken.md")).toContain("node dev/e2e-broken-dispatch.mjs send");
  });
});

// web#626: the short batch. No list of the world above marks a sample, and its commits go as web#603 left them;
// the lists of the commit here mark three: two of a list nobody names, one of the pull request's own.
/** A list with some of its samples marked for the short batch. */
const mark = (text: string, ...ids: string[]) => JSON.stringify({ samples: (JSON.parse(text) as { samples: { id: string }[] }).samples.map((s) => (ids.includes(s.id) ? { ...s, [MARK]: true } : s)) });
const A_MARKED = mark(OWN, "A2");
const B_MARKED = mark(OTHER, "B1", "B5");
/** A sample of `listOf` as the tool reads it, with no mark: what is typed into the run of the short batch. */
const plain = (id: string, replace = "two") => ({ id, note: "", edits: [{ file: "src/a.ts", find: "one", replace }], specs: ["e2e/a.spec.ts"], expect: "red" });
/** The lists by their names, and in a list the samples as they stand: other.json before own.json. */
const BATCH_IDS = ["B1", "B5", "A2"];
const BATCH = JSON.stringify({ samples: BATCH_IDS.map((id) => plain(id)) });
const withShort = () => {
  const w = green();
  w.files.set(APP, { [A]: A_MARKED, [B]: B_MARKED });
  return w;
};
/** What was started, in its order: a list by its path, the short batch by its name. */
const went = (w: ReturnType<typeof world>) => w.started.map((s) => s.inputs.list ?? SHORT);
/** The name of a short batch's run: no list, and the commit its marks were read at. */
const shortName = (more: { sha?: string; at?: string; by?: string } = {}) => named({ sha: more.sha ?? APP, list: "", list_ref: more.at ?? APP, by: more.by ?? "somebody else" });
/** The moment the last of a made-up run's samples had its machine. */
const lastMachine = (r: Run, now: number) => Math.max(...jobsAt(r, now).filter((j) => j.name.startsWith("broken: ")).map((j) => Date.parse(j.started_at)));
const SHORT_ROW = `| **${SHORT}** |`;

describe("the short batch goes before every other list (web#626)", () => {
  it("is started first though nobody named it; the first list when every sample of it has a machine; the others when every sample of the first has", async () => {
    const w = withShort();
    const done = await send(ask({ lists: [A, B] }), w.deps());
    expect(done.code).toBe(0);
    expect(went(w)).toEqual([SHORT, A, B]);
    const [short, first, other] = w.runs;
    // The short batch is asked for at once; its run is there 2 s later, the list's job waits 60 s and takes 20 s, the
    // three samples then wait 30, 40 and 50 s: the last has its machine 132 s after it was asked for.
    expect(w.started[0].at).toBe(T0);
    expect(lastMachine(short, w.now)).toBe(T0 + 132e3);
    expect(w.started[1].at).toBeGreaterThanOrEqual(T0 + 132e3);
    expect(w.started[1].at).toBeLessThan(T0 + 132e3 + 15e3);
    // The first list is triggered 140 s in; the last of its four samples has its machine 140 s after that.
    expect(first.created).toBe(T0 + 140e3);
    expect(lastMachine(first, w.now)).toBe(T0 + 280e3);
    expect(w.started[2].at).toBeGreaterThanOrEqual(T0 + 280e3);
    expect(w.started[2].at).toBeLessThan(T0 + 280e3 + 15e3);
    // Every run but the short batch's is triggered after the last sample of the short batch had its machine.
    for (const r of [first, other]) expect(r.created, r.title).toBeGreaterThan(lastMachine(short, w.now));
    expect(done.text).toContain("- The short batch went first: every sample of it had its machine at 12-25 03:02:12; the list after it was triggered at 12-25 03:02:20.\n");
    expect(done.text).toContain("- The order: every sample of the first list had its machine at 12-25 03:04:40; the first of the other lists was triggered at 12-25 03:04:53.\n");
    expect(done.text).toContain(`${SHORT_ROW} [${short.id}](${urlOf(short.id)}) | **started now** | Ke 复核 | 12-25 03:00:02 |`);
    expect(done.text).toContain(`| \`${A}\` (the first) | [${first.id}](${urlOf(first.id)}) | **started now** | Ke 复核 | 12-25 03:02:20 |`);
    expect(done.text).toContain(`| \`${B}\` | [${other.id}](${urlOf(other.id)}) | **started now** | Ke 复核 | 12-25 03:04:53 |`);
    // Which samples the batch is, and where each is marked: from the lists, as the commit has them.
    expect(done.text).toContain(`- **The short batch** is the 3 samples that the lists of \`${LISTS}/\` mark \`"boundary": true\` at \`${APP}\`: \`B1\` of \`${B}\`, \`B5\` of \`${B}\`, \`A2\` of \`${A}\`. They are started before every list in a run of their own, that list typed into the run; each runs once more with its own list.\n`);
    expect(done.text).not.toContain("there is no short batch");
    // The rows stand in the order the lists went, in both tables.
    const tables = done.text.split("\n\n").filter((part) => part.startsWith("| list |"));
    expect(tables).toHaveLength(2);
    for (const table of tables) {
      expect(table.indexOf(SHORT_ROW)).toBeGreaterThan(-1);
      expect(table.indexOf(SHORT_ROW)).toBeLessThan(table.indexOf(`| \`${A}\``));
      expect(table.indexOf(`| \`${A}\``)).toBeLessThan(table.indexOf(`| \`${B}\``));
    }
  });

  it("is made of the marked samples of every list of the commit, named or not, and typed into its run with the commit the marks were read at", async () => {
    const w = withShort();
    const done = await send(ask({ pr: "7" }), w.deps());
    expect(done.code).toBe(0);
    // One list was named, the pull request's own; two of the three marked samples are another list's.
    expect(w.started.map((s) => s.inputs)).toEqual([
      { sha: APP, list_json: BATCH, list_ref: APP, pr: "7", by: "Ke 复核" },
      { sha: APP, list: A, list_ref: APP, pr: "7", by: "Ke 复核" },
    ]);
    expect(w.asked.filter((a) => a[0] === "workflow")[0]).toEqual(["workflow", "run", "e2e-broken.yml", "--repo", REPO, "--ref", "main", "-f", `sha=${APP}`, "-f", `list_json=${BATCH}`, "-f", `list_ref=${APP}`, "-f", "pr=7", "-f", "by=Ke 复核"]);
    // The mark is not in what is typed in: a copy of the workflow's tool from before web#626 reads it as any list.
    expect(BATCH).not.toContain(MARK);
    expect(readList(BATCH).samples.map((s: { id: string }) => s.id)).toEqual(BATCH_IDS);
    // The name GitHub gives the run tells the commit that is broken and the commit the marks were read at.
    expect(w.runs[0].title).toBe(`broken ${APP} ${TYPED} at ${APP} by Ke 复核`);
    expect(w.runs[0].title).toBe(titleOf({ sha: APP, list: "", listRef: APP, by: "Ke 复核" }));
    expect(readTitle(w.runs[0].title)).toEqual({ sha: APP, list: null, listRef: APP, by: "Ke 复核" });
    expect(w.runs[0].ids).toEqual(BATCH_IDS);
    // No sample is taken out of its list for it: the marked one of the first list runs there as well.
    expect(w.runs[1].ids).toEqual(idsOf(OWN));
    expect(w.runs[1].created).toBeGreaterThan(lastMachine(w.runs[0], w.now));
    expect(done.text).toContain(`| \`${A}\` | [${w.runs[1].id}](${urlOf(w.runs[1].id)}) | **started now** |`);
    // One list was named: nothing else waits for it, so there is no second order to tell.
    expect(done.text).not.toContain("- The order:");
  });

  it("reads the marks where the lists are read: at --list-ref, not at the commit that is broken", async () => {
    const w = green();
    w.files.set(MAIN, { [A]: A_MARKED });
    const done = await send(ask({ listRef: "main" }), w.deps());
    expect(done.code).toBe(0);
    expect(w.started.map((s) => s.inputs)).toEqual([
      { sha: APP, list_json: JSON.stringify({ samples: [plain("A2")] }), list_ref: MAIN, by: "Ke 复核" },
      { sha: APP, list: A, list_ref: MAIN, by: "Ke 复核" },
    ]);
    expect(done.text).toContain(`- **The short batch** is the 1 sample that the lists of \`${LISTS}/\` mark \`"boundary": true\` at \`${MAIN}\`: \`A2\` of \`${A}\`.`);
  });

  it("is not there for a commit whose lists mark no sample: the lists go as before, the receipt says so, and no sample is left out", async () => {
    const w = green();
    // A file beside the lists that is no list, and a list deeper down, are not read for marks.
    w.files.set(APP, { [A]: OWN, [B]: OTHER, [`${LISTS}/README.md`]: "not a list", [`${LISTS}/old/deep.json`]: mark(listOf("D1"), "D1") });
    const done = await send(ask({ lists: [A, B] }), w.deps());
    expect(done.code).toBe(0);
    expect(w.started.map((s) => s.inputs)).toEqual([
      { sha: APP, list: A, list_ref: APP, by: "Ke 复核" },
      { sha: APP, list: B, list_ref: APP, by: "Ke 复核" },
    ]);
    expect(w.runs.map((r) => r.ids)).toEqual([idsOf(OWN), idsOf(OTHER)]);
    expect(w.started[1].at).toBeGreaterThanOrEqual(lastMachine(w.runs[0], w.now));
    expect(done.text).toContain(`- No sample of the lists of \`${LISTS}/\` is marked \`"boundary": true\` at \`${APP}\`: there is no short batch to go first, the lists go the first named alone and then the others, and no sample is left out for it.\n`);
    expect(done.text).not.toContain(SHORT_ROW);
    expect(done.text).not.toContain("- The short batch went first");
    // A commit with no such directory at all goes the same way.
    const bare = green();
    bare.files.set(APP, { "lists/own.json": OWN });
    const far = await send(ask({ lists: ["lists/own.json"] }), bare.deps());
    expect(far.code).toBe(0);
    expect(went(bare)).toEqual(["lists/own.json"]);
    expect(far.text).toContain("there is no short batch to go first");
  });

  it("has one run for a commit: sent again nothing is started, and a list sent later finds it there", async () => {
    const w = withShort();
    await send(ask(), w.deps());
    expect(went(w)).toEqual([SHORT, A]);
    for (const later of [0, 3600e3]) {
      w.now += later;
      const again = await send(ask({ by: SECOND }), w.deps());
      expect(again.code).toBe(0);
      expect(w.started).toHaveLength(2);
      expect(again.text).toContain(`${SHORT_ROW} [${w.runs[0].id}](${urlOf(w.runs[0].id)}) | was there | Ke 复核 |`);
      expect(again.text).toContain(`| \`${A}\` | [${w.runs[1].id}](${urlOf(w.runs[1].id)}) | was there | Ke 复核 |`);
    }
    const from = w.now;
    const more = await send(ask({ by: SECOND, lists: [B] }), w.deps());
    expect(more.code).toBe(0);
    expect(w.started.slice(2)).toEqual([{ at: from, ref: "main", inputs: { sha: APP, list: B, list_ref: APP, by: SECOND } }]);
  });

  it("is told by the commit in its run's name and by that commit's marked samples: the same samples read elsewhere are one batch, others are another", async () => {
    // Read at another commit whose lists mark the same samples, word for word: that run is the batch, whatever
    // else is other there (a sample that is not marked broken another way, a list more).
    const same = withShort();
    same.files.set(SAME, { [A]: mark(OWN_CHANGED, "A2"), [B]: B_MARKED, [`${LISTS}/more.json`]: listOf("M1") });
    const there = same.addRun(shortName({ at: SAME }), 3600e3, { ids: BATCH_IDS });
    const kept = await send(ask(), same.deps());
    expect(kept.code).toBe(0);
    expect(went(same)).toEqual([A]);
    expect(kept.text).toContain(`${SHORT_ROW} [${there.id}](${urlOf(there.id)}) | was there | somebody else |`);

    // Read at a commit where a marked sample is broken another way, or where another sample is marked: not this batch.
    const a2Changed = JSON.stringify({ samples: ["A1", "A2", "A3", "A4"].map((id) => (id === "A2" ? { ...plain(id, "three"), [MARK]: true } : plain(id))) });
    for (const lists of [{ [A]: a2Changed, [B]: B_MARKED }, { [A]: A_MARKED, [B]: mark(OTHER, "B1") }]) {
      const other = withShort();
      other.files.set(CHANGED, lists);
      other.addRun(shortName({ at: CHANGED }), 3600e3, { ids: BATCH_IDS });
      const sent = await send(ask(), other.deps());
      expect(sent.code).toBe(0);
      expect(went(other)).toEqual([SHORT, A]);
      expect(sent.text).toContain(`${SHORT_ROW} [${other.runs[1].id}](${urlOf(other.runs[1].id)}) | **started now** |`);
    }
  });

  it("passes over another commit's short batch and a list typed in by hand, and starts its own", async () => {
    const w = withShort();
    w.addRun(shortName({ sha: MAIN }), 3600e3, { ids: BATCH_IDS });
    // Typed by hand with no commit beside it, and typed by hand beside this very commit with other samples in it.
    w.addRun(named({ sha: APP, list: "", list_ref: "", by: "typed by hand" }), 3600e3, { ids: BATCH_IDS });
    w.addRun(shortName({ by: "typed by hand" }), 3600e3, { ids: ["X1", "B1"] });
    w.addRun(named({ sha: APP, list: "", list_ref: "main", by: "typed by hand" }), 3600e3, { ids: BATCH_IDS });
    const done = await send(ask(), w.deps());
    expect(done.code).toBe(0);
    expect(went(w)).toEqual([SHORT, A]);
    expect(done.text).toContain(`${SHORT_ROW} [${w.runs[4].id}](${urlOf(w.runs[4].id)}) | **started now** | Ke 复核 |`);
    expect(done.text).toContain("- 3 runs of the last 30 days have no name that tells the commit and the list (started before web#603, or with the list typed in by hand): not looked at.\n");
  });

  it("does not take a short batch that was cut off as there: its samples are owed, and it is started again", async () => {
    const w = withShort();
    const cut = w.addRun(shortName(), 3600e3, { ids: BATCH_IDS, cancelledAt: w.now - 3600e3 + 100e3 });
    const done = await send(ask(), w.deps());
    expect(done.code).toBe(0);
    expect(went(w)).toEqual([SHORT, A]);
    expect(done.text).toContain(`- Not taken as there for ${SHORT}: run [${cut.id}](${urlOf(cut.id)}), it ended cancelled with a sample that has no result (its table says which). Its samples were owed.\n`);
    // Cancelled by GitHub's word, but with a result for every sample and the table made: that one is there.
    const whole = withShort();
    const full = whole.addRun(shortName(), 3600e3, { ids: BATCH_IDS, cancelledAt: whole.now - 60e3 });
    const kept = await send(ask(), whole.deps());
    expect(went(whole)).toEqual([A]);
    expect(kept.text).toContain(`${SHORT_ROW} [${full.id}](${urlOf(full.id)}) | was there | somebody else |`);
  });

  it("is not started, as nothing is, until the commit's own CI is green", async () => {
    const w = world();
    w.files.set(APP, { [A]: A_MARKED, [B]: B_MARKED });
    w.addCi(APP, { conclusion: null, jobs: ciJobs(ciJob(WEBKIT, null)) });
    const done = await send(ask({ lists: [A, B] }), w.deps());
    expect(done.code).toBe(1);
    expect(done.text).toMatch(/^REFUSED: the commit's own CI is not green, so nothing was started for a{40}\.\n/);
    expect(w.started).toEqual([]);
  });

  it("holds the lists after it back when its run breaks, and when its samples do not have their machines in time", async () => {
    const broken = withShort();
    broken.going = { planEnds: "failure" };
    const stopped = await send(ask({ lists: [A, B] }), broken.deps());
    expect(stopped.code).toBe(1);
    expect(went(broken)).toEqual([SHORT]);
    expect(stopped.text).toContain(`STOPPED: the job that reads the short batch ended failure (run ${broken.runs[0].id}), so the lists after it were not started.`);
    expect(stopped.text).toContain(`| \`${A}\` (the first) | **no run** | not started |`);
    expect(stopped.text).toContain(`| \`${B}\` | **no run** | not started |`);

    const slow = withShort();
    slow.going = { waits: () => 40 * 60e3 };
    const first = await send(ask({ lists: [A, B], wait: 5 }), slow.deps());
    expect(first.code).toBe(3);
    expect(went(slow)).toEqual([SHORT]);
    expect(first.text).toContain(`NOT YET: after 5 min 0 of 3 samples of the short batch have a machine (run ${slow.runs[0].id}). The lists after it were not started; the same command again goes on from here.`);
    // The same words again, an hour on: the short batch is there, and the rest goes on from it.
    slow.going = {};
    slow.now += 3600e3;
    const again = await send(ask({ lists: [A, B], wait: 5 }), slow.deps());
    expect(again.code).toBe(0);
    expect(went(slow)).toEqual([SHORT, A, B]);
  });

  it("asks after the CI once more before the first list: red by then, nothing after the short batch is started", async () => {
    const w = withShort();
    w.meanwhile = (now) => {
      if (now > T0 + 60e3) Object.assign(w.ci[0].run, { conclusion: "failure" });
    };
    const done = await send(ask({ lists: [A, B] }), w.deps());
    expect(done.code).toBe(1);
    expect(went(w)).toEqual([SHORT]);
    expect(done.text).toContain("STOPPED: the commit's own CI is not green any more, so the lists after the short batch were not started.\n- run 500 of ci.yml");
  });

  it("waits for a first list that was there before the short batch was: the others go when both have their machines", async () => {
    const w = withShort();
    // Somebody typed the first list by hand, a moment ago, with no short batch before it.
    w.addRun(named({ sha: APP, list: A, list_ref: APP, by: "typed by hand" }), 0);
    const done = await send(ask({ lists: [A, B] }), w.deps());
    expect(done.code).toBe(0);
    expect(went(w)).toEqual([SHORT, B]);
    const [typed, short, other] = w.runs;
    expect(other.created).toBeGreaterThan(lastMachine(short, w.now));
    expect(other.created).toBeGreaterThan(lastMachine(typed, w.now));
    expect(done.text).toContain(`| \`${A}\` (the first) | [${typed.id}](${urlOf(typed.id)}) | was there | typed by hand |`);
  });

  it("starts nothing when a list of the commit cannot be read for its marks, or two lists mark a sample of one name", async () => {
    const torn = withShort();
    torn.files.set(APP, { [A]: A_MARKED, [B]: B_MARKED, [`${LISTS}/torn.json`]: '{ "samples": [' });
    const first = await send(ask(), torn.deps());
    expect(first.code).toBe(1);
    expect(first.text).toMatch(new RegExp(`^REFUSED: nothing was started\\.\\n- ${LISTS}/torn\\.json: the list is not JSON: `));
    expect(torn.started).toEqual([]);
    // Named as well, the same list is one fault, not two.
    const named2 = await send(ask({ lists: [A, `${LISTS}/torn.json`] }), torn.deps());
    expect(named2.text.split("\n").filter((line) => line.startsWith("- "))).toHaveLength(1);

    const twins = withShort();
    twins.files.set(APP, { [A]: A_MARKED, [`${LISTS}/twin.json`]: mark(listOf("A2", "T1"), "A2") });
    const second = await send(ask(), twins.deps());
    expect(second.code).toBe(1);
    expect(second.text).toBe(`REFUSED: nothing was started.\n- ${SHORT}: the sample A2 is marked in ${A} and in ${LISTS}/twin.json, and one run has a name once\n`);
    expect(twins.started).toEqual([]);
    // `receipt` says the same and reads no run.
    expect(readRuns({ sha: APP, lists: [A], repo: REPO }, twins.deps())).toEqual({ code: 1, text: `- ${SHORT}: the sample A2 is marked in ${A} and in ${LISTS}/twin.json, and one run has a name once\n` });
  });
});

describe("the short batch, made from the lists (web#626)", () => {
  const file = (path: string, text: string) => ({ path, text });

  it("takes the samples marked true, in the order they are given, and leaves the mark out of the list it makes", () => {
    const made = shortBatchOf([file(B, B_MARKED), file(A, A_MARKED)]);
    expect(made).toEqual({
      json: BATCH,
      ids: BATCH_IDS,
      from: [
        { id: "B1", list: B },
        { id: "B5", list: B },
        { id: "A2", list: A },
      ],
    });
    // Marked false is not marked; a list with no mark gives nothing, and so do no lists at all.
    const off = JSON.stringify({ samples: [{ ...plain("A1"), [MARK]: false }] });
    expect(shortBatchOf([file(A, off), file(B, OTHER)])).toBeNull();
    expect(shortBatchOf([])).toBeNull();
    // What a sample has beside its change goes with it: its note, its grep, what is expected of it.
    const full = { id: "G1", note: "the limit is fifteen", [MARK]: true, edits: [{ file: "src/a.ts", find: "one", replace: "" }], specs: ["e2e/a.spec.ts", "e2e/b.spec.ts"], grep: "one|two", expect: "green" };
    const { [MARK]: _, ...unmarked } = full;
    expect(JSON.parse(shortBatchOf([file(A, JSON.stringify({ about: "a list", samples: [full] }))])?.json ?? "")).toEqual({ samples: [unmarked] });
  });

  it("is a fault of the lists, said with the file, when a list cannot be read or the batch cannot be one run", () => {
    expect(() => shortBatchOf([file(A, A_MARKED), file(B, "{}")])).toThrow(`${B}: the list has no "samples": [ … ]`);
    // A copy of this tool from before web#626 did not know the word: it said so of the sample, and started nothing.
    expect(() => shortBatchOf([file(A, mark(OWN, "A2").replace(`"${MARK}"`, '"edge"'))])).toThrow(`${A}: sample 2 (A2): "edge" is not a word of the list (id, note, boundary, edits, specs, grep, project, expect)`);
    const long = JSON.stringify({ samples: [{ ...plain("L1"), note: "n".repeat(MOST_TYPED), [MARK]: true }] });
    expect(() => shortBatchOf([file(A, long)])).toThrow(/^the short batch is 6\d{4} characters as a list: more than the 60000 that are typed into a run$/);
    const many = (name: string, from: number) => file(name, mark(listOf(...Array.from({ length: 60 }, (_, n) => `S${from + n}`)), ...Array.from({ length: 60 }, (_, n) => `S${from + n}`)));
    expect(() => shortBatchOf([many(A, 0), many(B, 60)])).toThrow("the short batch has 120 samples: one run takes 100 at most");
    for (const text of [`${B}: `, "the short batch"]) {
      try {
        shortBatchOf(text === "the short batch" ? [many(A, 0), many(B, 60)] : [file(B, "{}")]);
        expect.unreachable();
      } catch (e) {
        expect((e as { ofTheLists?: boolean }).ofTheLists, text).toBe(true);
      }
    }
  });
});

// web#722: the short samples of a list run in one job. The lists of the world above name no case, so every sample
// of theirs has a job of its own, as it had; the lists here name cases, and their samples share jobs.
const shortList = (...ids: string[]) => JSON.stringify({ samples: ids.map((id) => ({ id, edits: [{ file: "src/a.ts", find: "one", replace: "two" }], specs: ["e2e/a.spec.ts"], ...(id.startsWith("W") ? {} : { grep: "one case of it" }) })) });
/** Four short samples: one job. */
const OWN_SHORT = shortList("A1", "A2", "A3", "A4");
/** Twelve short samples between two that run their files whole: a job for each of those, and two jobs of six. */
const MIXED_IDS = ["W1", ...Array.from({ length: 12 }, (_, i) => `K${i + 1}`), "W2"];
const MIXED = shortList(...MIXED_IDS);
const sharing = () => {
  const w = green();
  w.files.set(APP, { [A]: OWN_SHORT, [B]: MIXED });
  return w;
};
const sampleJobNames = (r: Run, now: number) => jobsAt(r, now).filter((j) => j.name.startsWith("broken: ")).map((j) => j.name);

describe("samples that share a job (web#722)", () => {
  it("starts the others when the job of the first list's samples has its machine: that is every sample's machine", async () => {
    const w = sharing();
    const done = await send(ask({ lists: [A, B] }), w.deps());
    expect(done.code).toBe(0);
    expect(listsStarted(w)).toEqual([A, B]);
    const [first, other] = w.runs;
    expect(sampleJobNames(first, w.now)).toEqual(["broken: 1 of 1, A1 and 3 more"]);
    // The run is there 2 s after it was asked for; the list's job waits 60 s and takes 20 s; the one job of the
    // four samples waits 30 s: every sample has its machine 112 s after the first list was asked for.
    const machine = T0 + 112e3;
    expect(lastMachine(first, w.now)).toBe(machine);
    expect(w.started[1].at).toBeGreaterThanOrEqual(machine);
    expect(w.started[1].at).toBeLessThan(machine + 15e3);
    expect(w.said).toContain(`waiting: 0 of 4 samples of ${A} have a machine`);
    expect(w.said).not.toContain(`waiting: 1 of 4 samples of ${A} have a machine`);
    expect(done.text).toContain("- The order: every sample of the first list had its machine at 12-25 03:01:52; the first of the other lists was triggered at ");
    expect(done.text).toContain(`| \`${A}\` (the first) | [${first.id}](${urlOf(first.id)}) | **started now** | Ke 复核 | 12-25 03:00:02 | in progress, 4 of 4 samples on a machine | 1 min 00 s | 4 | 1 min 50 s, 1 min 50 s | — | — | — |\n`);
    expect(done.text).toContain(`| \`${B}\` | [${other.id}](${urlOf(other.id)}) | **started now** | Ke 复核 |`);
  });

  it("counts a sample as on a machine when its job is, and the times of the samples' jobs once for each job", async () => {
    const w = sharing();
    await send(ask({ lists: [A, B] }), w.deps());
    const [first, other] = w.runs;
    expect(sampleJobNames(other, other.created + 600e3)).toEqual(["broken: W1", "broken: 2 of 4, K1 and 5 more", "broken: 3 of 4, K7 and 5 more", "broken: W2"]);
    // The other list's job is through 80 s after its trigger; its four jobs then wait 30, 40, 50 and 60 s.
    w.now = other.created + 80e3 + 45e3;
    expect(readRuns({ sha: APP, lists: [A, B], repo: REPO }, w.deps()).text).toContain("| in progress, 7 of 14 samples on a machine | 1 min 00 s | 14 | 1 min 50 s, 2 min 00 s | — | — | — |\n");
    w.now += 3600e3;
    const done = readRuns({ sha: APP, lists: [A, B], repo: REPO }, w.deps());
    expect(done.code).toBe(0);
    // The first list: one job of four samples, 120 s each: 20 + 480 + 15 s on machines, and from the trigger
    // 110 s to the job's machine, 480 s of it, 20 s to the table's machine and 15 s of that.
    expect(done.text).toContain(`| \`${A}\` (the first) | [${first.id}](${urlOf(first.id)}) | was there | Ke 复核 | 12-25 03:00:02 | success | 1 min 00 s | 4 | 1 min 50 s, 1 min 50 s | 8 min 00 s, 8 min 00 s | 8 min 35 s | 10 min 25 s |\n`);
    // The other: four jobs, of 1, 6, 6 and 1 samples: 120, 720, 720 and 120 s.
    expect(done.text).toContain(" | success | 1 min 00 s | 14 | 2 min 00 s, 2 min 20 s | 2 min 00 s, 12 min 00 s | 28 min 35 s | ");
    expect(done.text).toContain(`| \`${A}\` (the first) | 1 min 00 s | 20 s | 30 s, 30 s | 8 min 00 s, 8 min 00 s | 20 s | 15 s |\n`);
    expect(done.text).toContain(`| \`${B}\` | 1 min 00 s | 20 s | 40 s, 1 min 00 s | 2 min 00 s, 12 min 00 s | 20 s | 15 s |\n`);
    expect(done.text).toContain(
      `- **Samples that share a job** (web#722). The short samples of a list run one after another in one job, and a sample has a machine when its job has one. For \`${A}\` (4 samples in 1 job), \`${B}\` (14 samples in 4 jobs) the times of **a sample's job** are of those jobs, once for each job; what each sample took of its job is in the table of the run.\n`,
    );
  });

  it("says nothing of shared jobs in a receipt whose lists have a job for every sample", async () => {
    const w = green();
    const { text } = await send(ask({ lists: [A, B] }), w.deps());
    expect(text).not.toContain("Samples that share a job");
  });

  it("takes a run as there when its table says every sample has a result, with a red one too, and starts nothing", async () => {
    const w = sharing();
    w.going = { result: (id) => (id === "A3" ? "failure" : "success") };
    await send(ask(), w.deps());
    w.now += 3600e3;
    const [run] = w.runs;
    expect(jobsAt(run, w.now).map((j) => [j.name, j.conclusion])).toEqual([[PLAN, "success"], ["broken: 1 of 1, A1 and 3 more", "failure"], [TABLE, "success"]]);
    expect(jobsAt(run, w.now).find((j) => j.name === TABLE)?.steps.map((s) => [s.name, s.conclusion])).toEqual([["Set up job", "success"], [RESULTS, "success"], [TABLE_END, "success"]]);
    const second = await send(ask({ by: SECOND }), w.deps());
    expect(second.code).toBe(0);
    expect(w.started).toHaveLength(1);
    expect(second.text).toContain(`| \`${A}\` | [${run.id}](${urlOf(run.id)}) | was there | Ke 复核 | 12-25 03:00:02 | failure |`);
  });

  it("does not take a run as there whose job of several was cut off: its table says a sample has no result", async () => {
    const w = sharing();
    // Cancelled while the one job of the four samples runs: 200 s in.
    w.going = { cancelledAt: T0 + 200e3 };
    await send(ask(), w.deps());
    w.going = {};
    w.now += 900e3;
    const second = await send(ask({ by: SECOND }), w.deps());
    expect(second.code).toBe(0);
    expect(w.started).toHaveLength(2);
    const [cut, whole] = w.runs;
    expect(second.text).toContain(`| \`${A}\` | [${whole.id}](${urlOf(whole.id)}) | **started now** | ${SECOND} |`);
    expect(second.text).toContain(`- Not taken as there for \`${A}\`: run [${cut.id}](${urlOf(cut.id)}), it ended cancelled with a sample that has no result (its table says which). Its samples were owed.\n`);
  });

  it("holds the other lists back when the first list's run ends with its job of several never on a machine", async () => {
    const w = sharing();
    // Cancelled when the list is read and the job of the samples still waits.
    w.going = { cancelledAt: T0 + 100e3 };
    const done = await send(ask({ lists: [A, B] }), w.deps());
    expect(done.code).toBe(1);
    expect(listsStarted(w)).toEqual([A]);
    expect(done.text).toContain("STOPPED: the run of the first list ended cancelled with 0 of 4 samples on a machine");
  });

  it("tells the short batch by its jobs when its samples share one: the first sample of a job and how many it has", async () => {
    const marked = () => {
      const w = green();
      w.files.set(APP, { [A]: mark(OWN_SHORT, "A2"), [B]: mark(shortList("B1", "B2", "B3", "B4", "B5", "B6", "B7"), "B1", "B5") });
      return w;
    };
    const w = marked();
    const first = await send(ask(), w.deps());
    expect(first.code).toBe(0);
    expect(went(w)).toEqual([SHORT, A]);
    expect(sampleJobNames(w.runs[0], w.now)).toEqual(["broken: 1 of 1, B1 and 2 more"]);
    // The three samples of the short batch have their machine when the one job has: 112 s after it was asked for.
    expect(w.started[1].at).toBeGreaterThanOrEqual(T0 + 112e3);
    expect(w.started[1].at).toBeLessThan(T0 + 127e3);
    expect(first.text).toContain("- The short batch went first: every sample of it had its machine at 12-25 03:01:52; the list after it was triggered at ");
    // It is there the next time, and nothing is started twice.
    w.now += 3600e3;
    const second = await send(ask({ by: SECOND }), w.deps());
    expect(went(w)).toEqual([SHORT, A]);
    expect(second.text).toContain(`${SHORT_ROW} [${w.runs[0].id}](${urlOf(w.runs[0].id)}) | was there | Ke 复核 |`);
    // A list typed in by hand beside the commit, with a job of other samples or of another number, is not the batch.
    for (const parts of [[{ name: groupName(1, 1, ["X1", "B5", "A2"]), ids: ["X1", "B5", "A2"] }], [{ name: groupName(1, 1, ["B1", "B5", "A2", "A3"]), ids: ["B1", "B5", "A2", "A3"] }], [{ name: groupName(1, 1, ["B1", "B5"]), ids: ["B1", "B5"] }]]) {
      const other = marked();
      other.addRun(shortName({ by: "typed by hand" }), 3600e3, { ids: parts[0].ids, parts });
      const done = await send(ask(), other.deps());
      expect(went(other), parts[0].name).toEqual([SHORT, A]);
      expect(done.text, parts[0].name).toContain("- 1 run of the last 30 days has no name that tells the commit and the list (started before web#603, or with the list typed in by hand): not looked at.\n");
    }
  });

  it("reads in the names of a run's jobs which run its samples, how many of them there are to be, and how many samples each has", () => {
    const job = (name: string) => ({ name });
    const alone = [job(PLAN), job(jobName("S1")), job(jobName("S2")), job(TABLE)];
    expect(sampleJobsOf(alone, ["S1", "S2", "S3"])).toEqual({ grouped: false, expected: 3, jobs: [{ job: alone[1], samples: 1, first: "S1" }, { job: alone[2], samples: 1, first: "S2" }] });
    // Before the list is read a run has no job of a sample: it is taken as one that will have a job for each.
    expect(sampleJobsOf([job(PLAN)], ["S1", "S2"])).toEqual({ grouped: false, expected: 2, jobs: [] });
    const shared = [job(PLAN), job(jobName("W1")), job(groupName(2, 3, ["K1", "K2", "K3"])), job(groupName(3, 3, ["K4", "K5"])), job(TABLE)];
    expect(sampleJobsOf(shared, ["W1", "K1", "K2", "K3", "K4", "K5"])).toEqual({
      grouped: true,
      expected: 3,
      jobs: [
        { job: shared[1], samples: 1, first: "W1" },
        { job: shared[2], samples: 3, first: "K1" },
        { job: shared[3], samples: 2, first: "K4" },
      ],
    });
    // The names are those the workflow's tool makes, for every list of the repository.
    for (const file of walk(LISTS, [".json"])) {
      const list = readList(read(file));
      const ids = list.samples.map((s: { id: string }) => s.id);
      const jobs = jobsOf(list);
      const read2 = sampleJobsOf(jobs.map((j: { name: string }) => job(j.name)), ids);
      expect(read2.expected, file).toBe(jobs.length);
      expect(read2.jobs.map((x: { samples: number; first: string }) => [x.samples, x.first]), file).toEqual(jobs.map((j: { ids: string[] }) => [j.ids.length, j.ids[0]]));
      expect(jobsAreOf(jobs.map((j: { name: string }) => job(j.name)), ids), file).toBe(true);
    }
  });

  it("takes the jobs of a run for those of some samples only when every job's first sample is one of them and the numbers add up", () => {
    const job = (name: string) => ({ name });
    const ids = ["B1", "B5", "A2"];
    expect(jobsAreOf([job(PLAN)], ids)).toBe(true);
    expect(jobsAreOf([job(PLAN), job(jobName("B1")), job(jobName("B5")), job(jobName("A2")), job(TABLE)], ids)).toBe(true);
    // On its way, with a job for every sample: some of the jobs are there.
    expect(jobsAreOf([job(jobName("B1")), job(jobName("X1"))], ids)).toBe(false);
    expect(jobsAreOf([job(groupName(1, 1, ids))], ids)).toBe(true);
    expect(jobsAreOf([job(groupName(1, 1, ["X1", "B5", "A2"]))], ids)).toBe(false);
    expect(jobsAreOf([job(groupName(1, 1, ["B1", "B5"]))], ids)).toBe(false);
    expect(jobsAreOf([job(groupName(1, 1, ["B1", "B5", "A2", "A3"]))], ids)).toBe(false);
    expect(jobsAreOf([job(groupName(1, 2, ["B1", "B5"])), job(jobName("A2"))], ids)).toBe(true);
    expect(jobsAreOf([job(groupName(1, 2, ["B1", "B5"])), job(jobName("X1"))], ids)).toBe(false);
    expect(jobsAreOf([job(groupName(1, 2, ["B1", "B5"])), job(groupName(2, 2, ["B1", "A2"]))], ids)).toBe(false);
  });

  it("takes a run as whole by the step of its table that says every sample has a result", () => {
    const step = (name: string, conclusion: string | null) => ({ name, conclusion });
    const several = (conclusion: string | null) => ({ name: groupName(1, 1, ["S1", "S2"]), steps: [step(CASES, conclusion)] });
    const table = (results: string | null, end: string | null) => ({ name: TABLE, steps: [step(RESULTS, results), step(TABLE_END, end)] });
    const over = { status: "completed", conclusion: "failure" };
    const ids = ["S1", "S2"];
    expect(standingOf({ status: "in_progress", conclusion: null }, [several(null)], ids)).toEqual({ there: true, how: "on its way" });
    // Every sample has a result: as expected (green) or not (red), the run is there.
    expect(standingOf(over, [several("success"), table("success", "success")], ids)).toEqual({ there: true, how: "over" });
    expect(standingOf(over, [several("failure"), table("success", "failure")], ids)).toEqual({ there: true, how: "over" });
    // A sample with no result: the job's own step ended red, as it does for a sample that was not noticed, and
    // only the table tells the two apart.
    expect(standingOf(over, [several("failure"), table("failure", "skipped")], ids)).toEqual({ there: false, why: "it ended failure with a sample that has no result (its table says which)" });
    expect(standingOf(over, [several("cancelled"), table("failure", "skipped")], ids)).toMatchObject({ there: false });
    // No table: its job was cut off, or it did not get as far as that step, or it is not there at all.
    expect(standingOf(over, [several("success"), table("cancelled", "cancelled")], ids)).toEqual({ there: false, why: "it ended failure with no table" });
    expect(standingOf(over, [several("success"), table("skipped", "skipped")], ids)).toEqual({ there: false, why: "it ended failure with no table" });
    expect(standingOf(over, [several("success"), table("success", "cancelled")], ids)).toEqual({ there: false, why: "it ended failure with no table" });
    expect(standingOf(over, [several("success"), { name: TABLE, steps: [] }], ids)).toEqual({ there: false, why: "it ended failure with no table" });
    expect(standingOf(over, [several("success")], ids)).toEqual({ there: false, why: "it ended failure with no table" });
    // The same step is the word for a run with a job for every sample, when its table has it: a sample cut off
    // at the job's limit ended its step, and has no result.
    const alone = (id: string, conclusion: string | null) => ({ name: jobName(id), steps: [step(CASES, conclusion)] });
    expect(standingOf(over, [alone("S1", "success"), alone("S2", "failure"), table("failure", "skipped")], ids)).toMatchObject({ there: false });
    expect(standingOf(over, [alone("S1", "success"), alone("S2", "failure"), table("success", "failure")], ids)).toEqual({ there: true, how: "over" });
  });

  it("counts the times of a run whose samples share jobs from GitHub's record of those jobs", () => {
    const at = (clock: string) => `2026-12-24T${clock}Z`;
    const job = (name: string, created: string, started: string, ended: string | null, runner = "GitHub Actions 3") => ({ name, status: ended ? "completed" : runner ? "in_progress" : "queued", conclusion: ended ? "success" : null, created_at: at(created), started_at: at(started), completed_at: ended ? at(ended) : null, runner_name: runner });
    const run = { status: "completed", conclusion: "success", created_at: at("15:21:02"), run_started_at: at("15:21:02") };
    const ids = ["W1", "K1", "K2", "K3"];
    const jobs = [job(PLAN, "15:21:03", "15:21:10", "15:21:22"), job(jobName("W1"), "15:21:22", "15:21:30", "15:23:30"), job(groupName(2, 2, ["K1", "K2", "K3"]), "15:21:22", "15:21:34", "15:23:04"), job(TABLE, "15:23:30", "15:23:35", "15:23:46")];
    expect(timesOf(run, jobs, ids)).toEqual({
      triggered: new Date(at("15:21:02")),
      planWaited: 8,
      samples: 4,
      grouped: true,
      sampleJobs: 2,
      withRunner: 4,
      lastRunner: new Date(at("15:21:34")),
      sampleWaited: { median: 28, longest: 32 },
      sampleRan: { median: 90, longest: 120 },
      onRunners: 12 + 120 + 90 + 11,
      whole: 164,
    });
    expect(partsOf(run, jobs, ids)).toEqual({ list: { queued: 8, ran: 12 }, samples: { queued: { median: 8, longest: 12 }, ran: { median: 90, longest: 120 } }, table: { queued: 5, ran: 11 } });
    // The job of three still waits: one sample of four has a machine, and the list does not have its machines yet.
    const waiting = [jobs[0], jobs[1], job(groupName(2, 2, ["K1", "K2", "K3"]), "15:21:22", "15:21:22", null, "")];
    expect(timesOf({ ...run, status: "in_progress", conclusion: null }, waiting, ids)).toMatchObject({ withRunner: 1, sampleJobs: 2, lastRunner: null, sampleRan: { median: null, longest: null } });
    // Its job has a machine and the other's record is not there yet: three of four, and still not every machine.
    expect(timesOf({ ...run, status: "in_progress", conclusion: null }, [jobs[0], jobs[2]], ids)).toMatchObject({ withRunner: 3, sampleJobs: 2, lastRunner: null });
  });
});

describe("the receipt tells the three parts of a run apart (web#626)", () => {
  it("has, for the list's job, the samples' jobs and the table's job, how long each was queued and how long it ran", async () => {
    const w = withShort();
    await send(ask({ lists: [A, B] }), w.deps());
    w.now += 3600e3;
    const done = readRuns({ sha: APP, lists: [A, B], repo: REPO }, w.deps());
    expect(done.code).toBe(0);
    expect(done.text).toContain("| list | the list's job: queued | ran | a sample's job: queued, median, longest | ran, median, longest | the table's job: queued | ran |\n");
    // In every run the list's job waits 60 s from the trigger and takes 20 s; the n-th sample's job waits 30 s and
    // 10 s more for each before it, from the moment the list was read, and takes 120 s; the table's job waits 20 s
    // from the end of the last sample and takes 15 s. Three, four and seven samples.
    expect(done.text).toContain(`${SHORT_ROW} 1 min 00 s | 20 s | 40 s, 50 s | 2 min 00 s, 2 min 00 s | 20 s | 15 s |\n`);
    expect(done.text).toContain(`| \`${A}\` (the first) | 1 min 00 s | 20 s | 40 s, 1 min 00 s | 2 min 00 s, 2 min 00 s | 20 s | 15 s |\n`);
    expect(done.text).toContain(`| \`${B}\` | 1 min 00 s | 20 s | 1 min 00 s, 1 min 30 s | 2 min 00 s, 2 min 00 s | 20 s | 15 s |\n`);
    expect(done.text).toContain(`A sample's job is queued from the moment GitHub made the job, which is when the list was read, to its machine. The table's job (\`${TABLE}\`) is queued from the moment GitHub made it, which is when the last sample ended, to its machine.`);
    // The row of web#603 stands as it stood, with the short batch read as well though nobody named it.
    expect(done.text).toContain(`${SHORT_ROW} [${w.runs[0].id}](${urlOf(w.runs[0].id)}) | was there | Ke 复核 | 12-25 03:00:02 | success | 1 min 00 s | 3 | 2 min 00 s, 2 min 10 s | 2 min 00 s, 2 min 00 s | 6 min 35 s | 4 min 45 s |\n`);
  });

  it("leaves out the parts a run on its way does not have yet, and has none for a list with no run", async () => {
    const w = withShort();
    // `send` is through 141 s in: the short batch's list is read and its three samples have their machines, none is
    // through; the first list's run is a second old and has no job yet.
    const { text } = await send(ask(), w.deps());
    expect(w.now).toBe(T0 + 141e3);
    expect(text).toContain(`${SHORT_ROW} 1 min 00 s | 20 s | 40 s, 50 s | — | — | — |\n`);
    expect(text).toContain(`| \`${A}\` | — | — | — | — | — | — |\n`);
    const reading = readRuns({ sha: APP, lists: [A, B], repo: REPO }, w.deps());
    expect(reading.code).toBe(1);
    expect(reading.text).toContain(`${SHORT_ROW} 1 min 00 s | 20 s | 40 s, 50 s | — | — | — |\n`);
    expect(reading.text).toContain(`| \`${B}\` | — | — | — | — | — | — |\n`);
    expect(reading.text).toContain(`| \`${B}\` | **no run** |`);
  });

  it("counts the parts from GitHub's record of the jobs: a sample's job from when it was made, the table's from when it was", () => {
    const at = (clock: string) => `2026-12-24T${clock}Z`;
    const job = (name: string, created: string, started: string, ended: string | null, runner = "GitHub Actions 3") => ({ name, status: ended ? "completed" : runner ? "in_progress" : "queued", conclusion: ended ? "success" : null, created_at: at(created), started_at: at(started), completed_at: ended ? at(ended) : null, runner_name: runner });
    const run = { status: "completed", conclusion: "success", created_at: at("23:08:25"), run_started_at: at("23:08:25") };
    const jobs = [
      job(PLAN, "23:08:26", "23:08:48", "23:09:06"),
      job(jobName("S1"), "23:09:06", "23:09:12", "23:10:55"),
      job(jobName("S2"), "23:09:06", "23:09:13", "23:11:03"),
      job(jobName("S3"), "23:09:06", "23:09:13", "23:11:11"),
      job(TABLE, "23:11:11", "23:21:56", "23:22:09"),
    ];
    expect(partsOf(run, jobs, ["S1", "S2", "S3"])).toEqual({
      list: { queued: 23, ran: 18 },
      samples: { queued: { median: 7, longest: 7 }, ran: { median: 110, longest: 118 } },
      table: { queued: 645, ran: 13 },
    });
    // On its way: the table's job is made and waits; a sample that waits has no machine, whatever its start says.
    const waiting = [jobs[0], jobs[1], job(jobName("S2"), "23:09:06", "23:09:06", null, ""), jobs[3], job(TABLE, "23:11:11", "23:11:11", null, "")];
    expect(partsOf({ ...run, status: "in_progress", conclusion: null }, waiting, ["S1", "S2", "S3"])).toEqual({
      list: { queued: 23, ran: 18 },
      samples: { queued: { median: 6, longest: 7 }, ran: { median: null, longest: null } },
      table: { queued: null, ran: null },
    });
    expect(partsOf(run, [], ["S1"])).toEqual({ list: { queued: null, ran: null }, samples: { queued: { median: null, longest: null }, ran: { median: null, longest: null } }, table: { queued: null, ran: null } });
  });
});

describe("the marks, as the repository has them (web#626)", () => {
  type Sample = { id: string; boundary?: boolean; edits: { file: string; find: string; replace: string }[] };
  const listAt = (path: string) => JSON.parse(read(path)) as { samples: Sample[] };
  const lists = walk(LISTS, [".json"]).sort();
  const HOMES = [
    { id: "K1-limit-fifteen", list: "dev/e2e-broken/web-574.json" },
    { id: "E1-limit-nine-and-a-half", list: "dev/e2e-broken/web-583.json" },
    { id: "E2-limit-fifteen", list: "dev/e2e-broken/web-583.json" },
  ];

  it("has K1, E1 and E2 marked in their own lists and no other sample: the three that give the ten seconds another number", () => {
    expect(MARK).toBe("boundary");
    expect(LISTS).toBe("dev/e2e-broken");
    expect(lists.length).toBeGreaterThanOrEqual(13);
    const marked = lists.flatMap((list) => listAt(list).samples.filter((s) => MARK in s).map((s) => ({ id: s.id, list, mark: s.boundary })));
    expect(marked).toEqual(HOMES.map((home) => ({ ...home, mark: true })));
    for (const { id, list } of HOMES) {
      const sample = listAt(list).samples.find((s) => s.id === id);
      expect(sample?.edits, id).toHaveLength(1);
      expect(sample?.edits[0].find, id).toBe("export const CHANGE_WITHIN_MS = 10_000;");
      expect(sample?.edits[0].replace, id).toMatch(/^export const CHANGE_WITHIN_MS = (?:9_500|15_000);$/);
    }
  });

  it("gives the short batch of three as one list the workflow's tool reads, each sample as its own list has it but for the mark", () => {
    const made = shortBatchOf(lists.map((path) => ({ path, text: read(path) })));
    expect(made?.from).toEqual(HOMES);
    expect(made?.ids).toEqual(HOMES.map((home) => home.id));
    const typed = JSON.parse(made?.json ?? "") as { samples: Sample[] };
    expect(readList(made?.json ?? "").samples).toEqual(typed.samples);
    for (const { id, list } of HOMES) {
      const { boundary, ...own } = readList(read(list)).samples.find((s: { id: string }) => s.id === id);
      expect(boundary, id).toBe(true);
      expect(typed.samples.find((s) => s.id === id), id).toEqual(own);
    }
    expect(made?.json).not.toContain(`"${MARK}"`);
    // Three samples are a few thousand characters: far from what a run can be given.
    expect(made?.json.length).toBeLessThan(MOST_TYPED / 10);
  });

  it("has every list beside them readable, so that no commit of main is refused for its lists", () => {
    for (const list of lists) expect(() => readList(read(list)), list).not.toThrow();
    // Twelve lists run on GitHub; the thirteenth needs a real core and is run by hand. With the short batch that is
    // one run more than before web#626 and three jobs more; no sample of a list is taken out.
    const count = (path: string) => readList(read(path)).samples.length;
    const onGitHub = lists.filter((path) => !path.endsWith("-real-core.json"));
    expect(onGitHub.map(count).reduce((a, b) => a + b, 0)).toBeGreaterThanOrEqual(139);
    expect(count("dev/e2e-broken/web-574.json")).toBe(62);
    expect(count("dev/e2e-broken/web-583.json")).toBe(8);
  });
});

describe("the mark, as the workflow's tool reads a list (web#626)", () => {
  const sample = (more: object = {}) => JSON.stringify({ samples: [{ id: "S1", edits: [{ file: "src/a.ts", find: "one", replace: "two" }], specs: ["e2e/a.spec.ts"], ...more }] });

  it("takes a sample marked true or false, gives the mark back only when it is true, and reads an unmarked list as it did", () => {
    expect(readList(sample({ boundary: true })).samples).toEqual([{ ...plain("S1"), boundary: true }]);
    expect(readList(sample({ boundary: false })).samples).toEqual([plain("S1")]);
    expect(readList(sample()).samples).toEqual([plain("S1")]);
    expect(Object.keys(readList(sample({ note: "n", boundary: true, grep: "g", expect: "green" })).samples[0])).toEqual(["id", "note", "boundary", "edits", "specs", "grep", "expect"]);
  });

  it("refuses a mark that is not true or false, and still every word it does not know", () => {
    for (const mark of ["true", 1, null, ["K1"]]) expect(() => readList(sample({ boundary: mark })), JSON.stringify(mark)).toThrow('sample 1 (S1): "boundary" is true or false');
    expect(() => readList(sample({ short: true }))).toThrow('sample 1 (S1): "short" is not a word of the list (id, note, boundary, edits, specs, grep, project, expect)');
  });

  it("is run by the workflow with a commit beside a typed list: the commit stands in the run's name, and no file is read for it", () => {
    // The run's name has ` at <list_ref>` whatever the list is; the checkout of the list's commit is only for a file.
    expect(runName).toContain("${{ inputs.list || 'a-list-typed-in' }}${{ inputs.list_ref && format(' at {0}', inputs.list_ref) || '' }}");
    expect(workflow).toMatch(/\n {6}- if: inputs\.list != ''\n {8}uses: actions\/checkout@v4\n {8}with:\n {10}ref: \$\{\{ inputs\.list_ref \|\| github\.sha \}\}\n/);
    // What is asked of a run does not look at list_ref: with list_json it is neither wanted nor refused.
    const asked = /- name: what was asked for\n([\s\S]*?)\n {6}# The tool is this workflow's own copy/.exec(workflow)?.[1] ?? "";
    expect(asked).toContain('if [ -n "$LIST" ] && [ -n "$LIST_JSON" ]; then no "give list or list_json, not both"; fi');
    expect(asked).not.toMatch(/LIST_REF|list_ref/);
    expect(named({ sha: APP, list: "", list_ref: MAIN, by: "Ke 复核" })).toBe(`broken ${APP} ${TYPED} at ${MAIN} by Ke 复核`);
  });
});

// web#818. A run was there and GitHub made no job of it for a quarter of an hour and more, three times in three
// days, and no receipt said in which stretch the time went. The two runs below are two of those, as GitHub has
// them (read 2026-12-29): the times of the runs and of their jobs are theirs.
describe("how long a run waited for its first job (web#818)", () => {
  const job = (name: string, made: string, started: string | null, ended: string | null, more: object = {}) => ({
    name,
    status: ended ? "completed" : started ? "in_progress" : "queued",
    conclusion: ended ? "success" : null,
    created_at: made,
    started_at: started ?? made,
    completed_at: ended,
    runner_name: started ? "GitHub Actions 1000016300" : null,
    runner_group_name: started ? "GitHub Actions" : null,
    labels: ["ubuntu-latest"],
    ...more,
  });
  const runOf = (id: number, name: string, event: string, made: string, updated: string, more: object = {}) => ({ id, name, event, status: "completed", conclusion: "success", created_at: made, run_started_at: made, updated_at: updated, run_attempt: 1, html_url: urlOf(id), ...more });
  const D = "2026-12-29T";
  const BROKEN = runOf(52490259829, "broken 099c by Ke v2 coder web#814", "workflow_dispatch", `${D}09:22:08Z`, `${D}09:36:39Z`);
  const BROKEN_JOBS = [
    job("which samples", `${D}09:34:32Z`, `${D}09:34:39Z`, `${D}09:34:50Z`),
    job("broken: 1 of 1, F1-cancel-takes-the-question-away-while-deleting and 5 more", `${D}09:34:50Z`, `${D}09:34:57Z`, `${D}09:36:11Z`),
    job("the table", `${D}09:36:11Z`, `${D}09:36:23Z`, `${D}09:36:39Z`),
  ];
  const BY_HAND = runOf(52481264981, "ci", "workflow_dispatch", `${D}08:24:45Z`, `${D}08:58:13Z`);
  const BY_HAND_JOBS = [
    job("check", `${D}08:47:24Z`, `${D}08:47:31Z`, `${D}08:48:51Z`),
    job("e2e-today (1)", `${D}08:47:25Z`, `${D}08:47:32Z`, `${D}08:54:44Z`),
    job("playwright-version", `${D}08:47:25Z`, `${D}08:47:37Z`, `${D}08:47:40Z`),
    job("e2e-webkit", `${D}08:47:40Z`, `${D}08:47:46Z`, `${D}08:51:15Z`),
    job("install-e2e", `${D}08:58:04Z`, `${D}08:58:10Z`, `${D}08:58:12Z`),
  ];
  const at = (t: string) => Date.parse(`${D}${t}Z`);

  it("tells the two stretches of the run of the lists that waited 12 min 31 s: 12 min 24 s with no job, then 7 s for the machine", () => {
    const w = waitsOf(BROKEN, BROKEN_JOBS, at("10:00:00"));
    expect(w).toMatchObject({ id: 52490259829, first: "which samples", toStart: 751, noJob: 744, noJobYet: null, toRunner: 7, slowest: { name: "the table", seconds: 12 }, late: true });
    expect(w.window).toEqual({ from: at("09:22:08"), to: at("09:34:32") });
    expect(w.noJob! + w.toRunner!).toBe(w.toStart);
  });

  it("tells the two stretches of the CI started by hand that waited 22 min 46 s: 22 min 39 s with no job, then 7 s for the machine", () => {
    const w = waitsOf(BY_HAND, BY_HAND_JOBS, at("10:00:00"));
    expect(w).toMatchObject({ first: "check", toStart: 1366, noJob: 1359, toRunner: 7, slowest: { name: "playwright-version", seconds: 12 }, late: true });
    expect(w.window).toEqual({ from: at("08:24:45"), to: at("08:47:24") });
  });

  it("does not call a run late whose first job was made within two minutes, however long that job then waited for its machine", () => {
    const run = runOf(7, "ci", "push", `${D}01:00:00Z`, `${D}01:30:00Z`);
    const quick = waitsOf(run, [job("check", `${D}01:00:03Z`, `${D}01:00:10Z`, `${D}01:01:00Z`)], at("02:00:00"));
    expect(quick).toMatchObject({ noJob: 3, toRunner: 7, toStart: 10, late: false, window: null });
    const edge = waitsOf(run, [job("check", `${D}01:02:00Z`, `${D}01:02:05Z`, `${D}01:03:00Z`)], at("02:00:00"));
    expect([edge.noJob, edge.late]).toEqual([LATE, false]);
    expect(waitsOf(run, [job("check", `${D}01:02:01Z`, `${D}01:02:05Z`, `${D}01:03:00Z`)], at("02:00:00")).late).toBe(true);
    // The job is there at once and waits ten minutes for a runner: that is the other stretch, and it is told as such.
    const noRunner = waitsOf(run, [job("check", `${D}01:00:02Z`, `${D}01:10:02Z`, `${D}01:11:00Z`)], at("02:00:00"));
    expect(noRunner).toMatchObject({ noJob: 2, toRunner: 600, toStart: 602, late: false });
  });

  it("calls a run late that has no job yet after two minutes, and not one that is over with none, nor one that is younger", () => {
    const going = runOf(8, "ci", "workflow_dispatch", `${D}01:00:00Z`, `${D}01:00:00Z`, { status: "queued", conclusion: null });
    expect(waitsOf(going, [], at("01:03:20"))).toMatchObject({ first: null, toStart: null, noJob: null, noJobYet: 200, toRunner: null, slowest: null, late: true, window: { from: at("01:00:00"), to: at("01:03:20") } });
    expect(waitsOf(going, [], at("01:01:00"))).toMatchObject({ noJobYet: 60, late: false, window: null });
    expect(waitsOf({ ...going, status: "completed", conclusion: "cancelled" }, [], at("05:00:00"))).toMatchObject({ noJobYet: null, late: false });
    // A job that is made and has no machine yet: the first stretch is known, the second is not.
    expect(waitsOf(going, [job("check", `${D}01:00:05Z`, null, null)], at("01:03:20"))).toMatchObject({ first: null, noJob: 5, noJobYet: null, toRunner: null, toStart: null, late: false });
  });

  it("reads a run that was run again from the start of its last attempt", () => {
    const again = runOf(9, "ci", "pull_request", `${D}01:00:00Z`, `${D}03:10:00Z`, { run_started_at: `${D}03:00:00Z`, run_attempt: 2 });
    expect(waitsOf(again, [job("check", `${D}03:00:04Z`, `${D}03:00:09Z`, `${D}03:01:00Z`)], at("04:00:00"))).toMatchObject({ noJob: 4, toRunner: 5, toStart: 9, late: false });
  });

  it("takes as beside a run the jobs that were on machines in its stretch with no job: not one that ended before it, began after it, or had no machine", () => {
    const window = { from: at("09:22:08"), to: at("09:34:32") };
    const other = runOf(52490120213, "broken 099c a-list-typed-in", "workflow_dispatch", `${D}09:21:15Z`, `${D}09:24:00Z`);
    const beside = besideOf(window, [
      {
        run: other,
        jobs: [
          job("which samples", `${D}09:21:20Z`, `${D}09:21:27Z`, `${D}09:21:40Z`),
          job("broken: 1 of 1, K1-limit-fifteen and 2 more", `${D}09:21:40Z`, `${D}09:21:47Z`, `${D}09:23:30Z`, { labels: ["ubuntu-latest"] }),
          job("the table", `${D}09:23:30Z`, `${D}09:23:40Z`, null),
          job("waits still", `${D}09:23:30Z`, null, null),
          job("after it", `${D}09:34:40Z`, `${D}09:34:45Z`, `${D}09:35:00Z`),
        ],
      },
    ]);
    expect(beside.map((b) => b.job)).toEqual(["broken: 1 of 1, K1-limit-fifteen and 2 more", "the table"]);
    expect(beside[0]).toEqual({ run: 52490120213, url: urlOf(52490120213), workflow: "broken 099c a-list-typed-in", event: "workflow_dispatch", job: "broken: 1 of 1, K1-limit-fifteen and 2 more", labels: ["ubuntu-latest"], group: "GitHub Actions" });
  });

  /** A hub that has the two runs, and one other run in the stretch of each; what is asked of it is kept. */
  const hubOf = (asked: string[]) => ({
    run: (id: string | number) => (asked.push(`run ${id}`), Number(id) === BROKEN.id ? BROKEN : BY_HAND),
    jobs: (id: string | number) => (asked.push(`jobs ${id}`), Number(id) === BROKEN.id ? BROKEN_JOBS : Number(id) === BY_HAND.id ? BY_HAND_JOBS : Number(id) === 52482087250 ? [job("check", `${D}08:25:00Z`, `${D}08:25:07Z`, `${D}08:26:30Z`), job("e2e-today (2)", `${D}08:25:01Z`, `${D}08:25:08Z`, `${D}08:36:00Z`, { labels: ["ubuntu-latest", "x64"] })] : []),
    runsAround: (from: number, to: number) => (asked.push(`around ${new Date(from).toISOString()} ${new Date(to).toISOString()}`), [BROKEN, BY_HAND, runOf(52482087250, "ci", "pull_request", `${D}08:25:00Z`, `${D}08:36:10Z`), runOf(11, "release", "workflow_run", `${D}06:00:00Z`, `${D}06:01:00Z`)]),
  });

  it("asks for the other runs of the time only for a run that is late, leaves out the run itself and the runs that were over before, and says what could not be read", () => {
    const asked: string[] = [];
    const read = readWaits(hubOf(asked), [{ run: BY_HAND, jobs: BY_HAND_JOBS }, { run: runOf(7, "ci", "push", `${D}01:00:00Z`, `${D}01:30:00Z`), jobs: [job("check", `${D}01:00:03Z`, `${D}01:00:10Z`, `${D}01:01:00Z`)] }], at("10:00:00"));
    // The run of the lists is in the answer and was not over before the stretch began: it is asked for its jobs, and has none on a machine in it.
    expect(asked).toEqual(["around 2026-12-29T08:24:45.000Z 2026-12-29T08:47:24.000Z", `jobs ${BROKEN.id}`, "jobs 52482087250"]);
    expect(read[0].beside).toHaveLength(2);
    expect(read[0].others).toBe(2);
    expect(read[1]).toMatchObject({ beside: null, waits: { late: false } });
    const broken = readWaits({ ...hubOf([]), runsAround: () => { throw new Error("gh api repos did not answer: HTTP 502"); } }, [{ run: BY_HAND, jobs: BY_HAND_JOBS }], at("10:00:00"));
    expect(broken[0].beside).toEqual({ unread: "gh api repos did not answer: HTTP 502" });
    expect(waitsText(broken)).toContain("The other runs of that time could not be read: gh api repos did not answer: HTTP 502.");
  });

  it("writes a row a run with the two stretches, and a line of its own for a run that had no job for more than two minutes, with the jobs beside it and their runners' labels", () => {
    const text = waitsText(readWaits(hubOf([]), [{ run: BROKEN, jobs: BROKEN_JOBS }, { run: BY_HAND, jobs: BY_HAND_JOBS }, { run: runOf(7, "ci", "push", `${D}01:00:00Z`, `${D}01:30:00Z`), jobs: [job("check", `${D}01:00:03Z`, `${D}01:00:10Z`, `${D}01:01:00Z`)] }], at("10:00:00")));
    const lines = text.split("\n");
    expect(lines[0]).toBe("### How long each run waited for its first job");
    expect(lines.filter((l) => l.startsWith("| ["))).toEqual([
      `| [52490259829](${urlOf(52490259829)}) | broken 099c by Ke v2 coder web\\#814 (workflow dispatch) | 12-29 20:22:08 | \`which samples\` | 12 min 31 s | **12 min 24 s** | 7 s | 12 s (\`the table\`) |`,
      `| [52481264981](${urlOf(52481264981)}) | ci (workflow dispatch) | 12-29 19:24:45 | \`check\` | 22 min 46 s | **22 min 39 s** | 7 s | 12 s (\`playwright-version\`) |`,
      `| [7](${urlOf(7)}) | ci (push) | 12-29 12:00:00 | \`check\` | 10 s | 3 s | 7 s | 7 s (\`check\`) |`,
    ]);
    const late = lines.filter((l) => l.startsWith("- **Run "));
    expect(late).toHaveLength(2);
    expect(late[0]).toBe(`- **Run [52490259829](${urlOf(52490259829)}) had no job for 12 min 24 s** (more than 2 min 00 s): from 12-29 20:22:08 to 12-29 20:34:32. Its first job then waited 7 s for its machine. No job of this repository was on a machine in that stretch (0 other runs of it looked at). Jobs of other repositories of the account are not seen from here.`);
    expect(late[1]).toBe(`- **Run [52481264981](${urlOf(52481264981)}) had no job for 22 min 39 s** (more than 2 min 00 s): from 12-29 19:24:45 to 12-29 19:47:24. Its first job then waited 7 s for its machine. In that stretch 2 jobs of 1 other run of this repository were on machines, runner labels \`ubuntu-latest\` (the group GitHub Actions), \`ubuntu-latest, x64\` (the group GitHub Actions): [52482087250](${urlOf(52482087250)}) ci (pull request): \`check\`, \`e2e-today (2)\`. Jobs of other repositories of the account are not seen from here.`);
    expect(waitsText([])).toBe("");
    // A run with no job yet says so in its row and in its line.
    const going = runOf(8, "ci", "workflow_dispatch", `${D}01:00:00Z`, `${D}01:00:00Z`, { status: "queued", conclusion: null });
    const still = waitsText(readWaits({ ...hubOf([]), runsAround: () => [] }, [{ run: going, jobs: [] }], at("01:03:20")));
    expect(still).toContain("| — | — | **3 min 20 s, and none yet** | — | — |");
    expect(still).toContain("had no job for 3 min 20 s** and has none yet (more than 2 min 00 s): from 12-29 12:00:00 to 12-29 12:03:20. No job of this repository was on a machine in that stretch (0 other runs of it looked at).");
  });

  it("`waits` reads runs by their numbers and starts nothing: every word to `gh` is a read of the API", () => {
    const asked: string[][] = [];
    const gh = (args: string[]) => {
      asked.push(args);
      const path = args[1] ?? "";
      const answer = (body: unknown) => ({ status: 0, stdout: JSON.stringify(body), stderr: "" });
      if (/\/actions\/runs\/52481264981\/jobs/.test(path)) return answer({ jobs: BY_HAND_JOBS });
      if (/\/actions\/runs\/52481264981$/.test(path)) return answer(BY_HAND);
      if (/\/actions\/runs\?created=/.test(path)) return answer({ workflow_runs: [BY_HAND] });
      return { status: 1, stdout: "", stderr: "gh: Not Found (HTTP 404)" };
    };
    const done = waitsOfRuns({ lists: ["52481264981"], repo: REPO }, { gh, now: () => at("10:00:00") });
    expect(done.code).toBe(0);
    expect(done.text).toContain("| ci (workflow dispatch) | 12-29 19:24:45 | `check` | 22 min 46 s | **22 min 39 s** | 7 s |");
    expect(done.text).toContain("had no job for 22 min 39 s**");
    expect(asked.every((a) => a[0] === "api" && a.length === 2)).toBe(true);
    expect(asked.map((a) => a[1])).toEqual([
      `repos/${REPO}/actions/runs/52481264981`,
      `repos/${REPO}/actions/runs/52481264981/jobs?per_page=100&page=1`,
      `repos/${REPO}/actions/runs?created=${encodeURIComponent("2026-12-29T02:24:45Z..2026-12-29T08:47:24Z")}&per_page=100&page=1`,
    ]);
    expect(waitsOfRuns({ lists: [], repo: REPO }, { gh, now: () => 0 })).toEqual({ code: 1, text: "- name a run: its number\n" });
    expect(waitsOfRuns({ lists: ["52481264981", "ci.yml"], repo: REPO }, { gh, now: () => 0 }).text).toBe("- ci.yml is not the number of a run\n");
  });

  it("is at the end of the receipt of `send` and of `receipt`, for the runs of the commit's own CI and for the lists' runs", async () => {
    const w = world();
    const ci = w.addCi(APP);
    const sent = await send({ sha: APP, by: "Ke 复核", lists: [A], repo: REPO, wait: 1 }, w.deps());
    expect(sent.text).toContain("### How long each run waited for its first job");
    const rows = (text: string) => text.slice(text.indexOf("### How long each run waited")).split("\n").filter((l) => l.startsWith("| ["));
    expect(rows(sent.text)[0]).toContain(`| [${ci}](${urlOf(ci)}) |`);
    expect(rows(sent.text).length).toBeGreaterThan(1);
    const read = readRuns({ sha: APP, lists: [A], repo: REPO }, w.deps());
    expect(rows(read.text).map((l) => l.split(" | ")[0])).toEqual(rows(sent.text).map((l) => l.split(" | ")[0]));
  });
});

// Ticket 831: two runs stood on one commit and the receipt did not say which list and which samples each had run
// (one was the short batch, whose name says only that its list was typed in). The receipt names, for every run, the
// path of its list and its samples by name; and a sample that more than one run of the commit ran is told in one
// line, which holds nothing back.
describe("ticket 831: the receipt says which list and which samples each run ran, and tells a sample that ran twice", () => {
  const section = (text: string) => text.slice(text.indexOf("### Which list and which samples each run ran"));

  it("names the path of each list and its samples as the list has them, with the run", async () => {
    const w = green();
    const done = await send(ask({ lists: [A, B] }), w.deps());
    expect(done.code).toBe(0);
    const [own, other] = w.runs;
    const said = section(done.text);
    expect(said).toContain(`- run [${own.id}](${urlOf(own.id)}), \`${A}\`, 4 samples: \`A1\`, \`A2\`, \`A3\`, \`A4\`.\n`);
    expect(said).toContain(`- run [${other.id}](${urlOf(other.id)}), \`${B}\`, 7 samples: \`B1\`, \`B2\`, \`B3\`, \`B4\`, \`B5\`, \`B6\`, \`B7\`.\n`);
    expect(said).toContain("give the run **and the path of its list**");
    expect(said).toContain(`- No sample of these lists ran more than once for \`${APP}\`, as far as the runs looked at tell.\n`);
    expect(said).not.toContain("Ran more than once");
    // `receipt` reads the same, and starts nothing.
    const read = readRuns(ask({ lists: [A, B] }), w.deps());
    expect(section(read.text)).toContain(`- run [${own.id}](${urlOf(own.id)}), \`${A}\`, 4 samples: \`A1\`, \`A2\`, \`A3\`, \`A4\`.\n`);
  });

  it("says of the short batch that it has no path, which samples it is, and of which lists", async () => {
    const w = withShort();
    const done = await send(ask(), w.deps());
    expect(done.code).toBe(0);
    const [short, own] = w.runs;
    const said = section(done.text);
    expect(said).toContain(`- run [${short.id}](${urlOf(short.id)}), **${SHORT}** (no path: the list is typed into the run, and the run's name says \`${TYPED}\`), 3 samples: \`B1\` of \`${B}\`, \`B5\` of \`${B}\`, \`A2\` of \`${A}\`. It is the proof of no list.\n`);
    // A2 ran in the short batch and with its own list: told, and said to be as it is meant.
    expect(said).toContain(`- **Ran more than once for \`${APP}\`** (told only: nothing is held back for it): \`A2\` of \`${A}\`, in runs [${short.id}](${urlOf(short.id)}), [${own.id}](${urlOf(own.id)}). One of the two is ${SHORT}, which runs its samples before their own list does: as it is meant.\n`);
    // B1 and B5 ran once: their own list was not asked for.
    expect(said).not.toMatch(/Ran more than once[^\n]*`B1`/);
  });

  it("starts a list whose samples another run of the commit ran already under the same path, and tells it in one line", async () => {
    // The same commit, the same path, the same samples by name, another content: the run that is there is not this
    // list's, so the list is started as before. What is new is the line.
    const w = green();
    const there = w.addRun(titleOf({ sha: APP, list: A, listRef: CHANGED, by: "somebody else" }), 3600e3);
    const done = await send(ask(), w.deps());
    expect(done.code).toBe(0);
    expect(listsStarted(w)).toEqual([A]);
    const started = w.runs[1];
    expect(done.text).toContain(`[${started.id}](${urlOf(started.id)}) | **started now** |`);
    expect(section(done.text)).toContain(`- **Ran more than once for \`${APP}\`** (told only: nothing is held back for it): \`A1\`, \`A2\`, \`A3\`, \`A4\` of \`${A}\`, in runs [${there.id}](${urlOf(there.id)}), [${started.id}](${urlOf(started.id)}).\n`);
    expect(section(done.text)).not.toContain("as it is meant");
  });

  it("counts a sample by the commit, the path of its list and its name: the same name in another list is another sample", () => {
    const run = (id: number) => ({ id, html_url: urlOf(id) });
    const rows = [
      { role: "first", list: A, ids: ["S1", "S2"], run: run(1), also: [run(2)], notWhole: [{ run: run(3), why: "cancelled" }], others: [] },
      { role: "other", list: B, ids: ["S1"], run: run(4), also: [], notWhole: [], others: [{ run: run(5), ran: [{ id: "S9", list: B }] }] },
    ];
    expect(ranTwice(rows)).toEqual([{ list: A, ids: ["S1", "S2"], runs: [run(1), run(2), run(3)] }]);
    expect(ranText(rows, APP)).toContain(`\`S1\`, \`S2\` of \`${A}\`, in runs [1](${urlOf(1)}), [2](${urlOf(2)}), [3](${urlOf(3)}).\n`);
    expect(ranTwice([{ role: "first", list: A, ids: ["S1"], run: null, also: [], notWhole: [], others: [] }])).toEqual([]);
    expect(ranText([{ role: "first", list: A, ids: ["S1"], run: null }], APP)).toContain(`- **no run**, \`${A}\`, 1 sample: \`S1\`.\n`);
  });
});

describe("what is about to be started is held against the commit first (web#859)", () => {
  // As it was on 2026-12-30: a pull request rewrote the line that two samples of an older list look for. On the
  // head that had the new line and the old list (a355ae6d) the list's run was started, and stopped in its first
  // job; on the next head (5b59a1a1) the two samples looked for the new line.
  const OLDER = "dev/e2e-broken/web-828.json";
  const PAGE = "src/pages/ItemPage.tsx";
  const CASES_FILE = "e2e/web-828.spec.ts";
  const WAS = "        if (location.pathname + location.search === pressedAt) throw err;\n";
  const IS = '        if (document.querySelector(`[data-open-item="${CSS.escape(id)}"] [role="alertdialog"]`)) throw err;\n';
  const older = (find: string) =>
    JSON.stringify({
      samples: [
        { id: "N1-said-as-before-wherever-the-person-is", edits: [{ file: PAGE, find, replace: "        if (pressedAt) throw err;\n" }], specs: [CASES_FILE] },
        { id: "N2-the-named-sentence-to-a-person-who-stayed-too", edits: [{ file: PAGE, find, replace: "        if (!pressedAt) throw err;\n" }], specs: [CASES_FILE] },
        { id: "N3-the-title-is-not-cut", edits: [{ file: PAGE, find: "      say(name);\n", replace: "" }], specs: [CASES_FILE] },
      ],
    });
  const page = `      try {\n${IS}      say(name);\n      } catch {}\n`;
  const STALE = "a355ae6d631003ba366418dfbad1227530c749dd";
  const MENDED = "5b59a1a1508cc93a57f711c24abb0c4db324806c";
  const at = (commit: string, list: string, more: Record<string, string> = {}) => {
    const w = world();
    w.files.set(commit, { [OLDER]: list, [PAGE]: page, [CASES_FILE]: "// cases\n", ...more });
    w.addCi(commit);
    return w;
  };

  it("refuses the head whose older list still looks for the line that was rewritten: N1 and N2 are named, with the edit and how many times the text is there, and nothing is started", async () => {
    const w = at(STALE, older(WAS));
    const got = await send(ask({ sha: STALE, lists: [OLDER] }), w.deps());
    expect(got.code).toBe(1);
    expect(got.text).toContain(`REFUSED: nothing was started. The lists that would be started do not fit the commit ${STALE}:\n`);
    expect(got.text).toContain(`- ${OLDER}: N1-said-as-before-wherever-the-person-is, edit 1: the text to find is in ${PAGE} 0 times, not once\n`);
    expect(got.text).toContain(`- ${OLDER}: N2-the-named-sentence-to-a-person-who-stayed-too, edit 1: the text to find is in ${PAGE} 0 times, not once\n`);
    expect(got.text).not.toContain("N3-");
    expect(w.started).toEqual([]);
  });

  it("lets the next head through, whose two samples look for the new line", async () => {
    const w = at(MENDED, older(IS));
    const got = await send(ask({ sha: MENDED, lists: [OLDER] }), w.deps());
    expect(got.code).toBe(0);
    expect(listsStarted(w)).toEqual([OLDER]);
  });

  it("says how many times when the text is there more than once, and names a file of cases the commit has not", async () => {
    const w = at(STALE, older(IS), { [PAGE]: `${page}${IS}` });
    const twice = await send(ask({ sha: STALE, lists: [OLDER] }), w.deps());
    expect(twice.text).toContain(`- ${OLDER}: N1-said-as-before-wherever-the-person-is, edit 1: the text to find is in ${PAGE} 2 times, not once\n`);
    const v = at(STALE, older(IS));
    delete v.files.get(STALE)![CASES_FILE];
    const gone = await send(ask({ sha: STALE, lists: [OLDER] }), v.deps());
    expect(gone.text).toContain(`- ${OLDER}: N1-said-as-before-wherever-the-person-is: ${CASES_FILE} is not a file of this commit\n`);
    expect([...w.started, ...v.started]).toEqual([]);
  });

  it("holds every list that is named against the commit, not the first alone: the first fits, another does not, and neither is started", async () => {
    const w = at(STALE, older(WAS), { [A]: OWN });
    const got = await send(ask({ sha: STALE, lists: [A, OLDER] }), w.deps());
    expect(got.code).toBe(1);
    expect(got.text).toContain(`- ${OLDER}: N1-said-as-before-wherever-the-person-is, edit 1:`);
    expect(w.started).toEqual([]);
  });

  it("holds the short batch's samples too, and says which list each is from", async () => {
    const marked = JSON.stringify({ samples: [{ ...(JSON.parse(older(WAS)) as { samples: object[] }).samples[0], [MARK]: true }] });
    const w = at(STALE, marked, { [A]: OWN });
    const got = await send(ask({ sha: STALE, lists: [A] }), w.deps());
    expect(got.code).toBe(1);
    expect(got.text).toContain(`- the short batch, from ${OLDER}: N1-said-as-before-wherever-the-person-is, edit 1: the text to find is in ${PAGE} 0 times, not once\n`);
    expect(w.started).toEqual([]);
  });

  it("reads the files at the commit that is broken, and the lists where the lists are read", async () => {
    // The list is read at main, where it looks for the new line; the commit that is broken has the old one.
    const w = at(STALE, older(WAS), { [PAGE]: page.replace(IS, WAS) });
    w.files.set(MAIN, { ...w.files.get(MAIN)!, [OLDER]: older(IS), [PAGE]: page, [CASES_FILE]: "// cases\n" });
    const got = await send(ask({ sha: STALE, lists: [OLDER], listRef: "main" }), w.deps());
    expect(got.code).toBe(1);
    expect(got.text).toContain(`- ${OLDER}: N1-said-as-before-wherever-the-person-is, edit 1: the text to find is in ${PAGE} 0 times, not once\n`);
    expect(got.text).toContain(`The lists are read at ${MAIN}; the files they change and their cases are read at ${STALE}.\n`);
  });

  it("does not hold a list that has its run already: nothing is started for it", async () => {
    const w = at(STALE, older(WAS));
    w.addRun(titleOf({ sha: STALE, list: OLDER, listRef: STALE, by: "Ke 复核" }), 3600e3, { ids: idsOf(older(WAS)), head_sha: MAIN });
    const got = await send(ask({ sha: STALE, lists: [OLDER] }), w.deps());
    expect(got.text).not.toContain("REFUSED");
    expect(w.started).toEqual([]);
  });

  it("only reads when it is asked for the receipt: a list that does not fit is not refused there", async () => {
    const w = at(STALE, older(WAS));
    const got = readRuns({ sha: STALE, lists: [OLDER], repo: REPO }, w.deps());
    expect(got.text).not.toContain("REFUSED");
    expect(got.text).toContain(`| \`${OLDER}\` | **no run** |`);
  });
});
