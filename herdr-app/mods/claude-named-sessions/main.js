// The Claude Code sessions running on this computer that someone named
// (/rename or `claude -n`), with their live Herdr status. Click one to go to it.
//
// Claude writes ~/.claude/sessions/<pid>.json per running session; a name the
// person gave has nameSource "user". A session is tied to a Herdr terminal by
// walking its process parents up to that terminal's shell pid (`hc get`).
// Hovering a session shows the first lines of the last prompt it received.
import { View, div } from "gpui-kit";
import { v_flex, h_flex, HoverCard } from "gpui-base";
import { agents, exec, home, run, settings, spaces, theme } from "herdr";
import * as fs from "fs/promises";

const POLL_MS = 4000;
const RANK = { blocked: 0, done: 1, working: 2, idle: 3 };
const TAIL_BYTES = 2000000; // transcripts grow to many MB; the last prompt is near the end
const PREVIEW_LINES = 5;
const PREVIEW_CHARS = 110; // about two wrapped rows of the card
const CARD_ANCHOR = "right_center"; // the card opens left of the row, clear of the list

// The last prompt a session received: typed by the person (origin "human", or a
// slash command) or sent by another Claude session (origin "peer" with a name).
// Subagent hand-backs, task notifications and system notes are not prompts.
async function lastPrompt(sessionId, cwd) {
  if (!sessionId || !cwd) return null;
  const file = `${home()}/.claude/projects/${cwd.replace(/[^a-zA-Z0-9]/g, "-")}/${sessionId}.jsonl`;
  const r = await exec("tail", ["-c", String(TAIL_BYTES), file]).catch(() => null);
  if (!r || !r.stdout) return null;
  const lines = r.stdout.split("\n");
  for (let i = lines.length - 1; i > 0; i--) {
    let d;
    try {
      d = JSON.parse(lines[i]);
    } catch (_) {
      continue;
    }
    const p = promptOf(d);
    if (p) return p;
  }
  return null;
}

function promptOf(d) {
  if (d.type !== "user" || d.isSidechain) return null;
  const o = d.origin;
  const at = d.timestamp;
  if (o?.kind === "peer") return o.name && !o.handback && o.body ? { from: o.name, at, text: o.body } : null;
  if (o && o.kind !== "human") return null;
  if (!o && d.isMeta) return null;
  const c = d.message?.content;
  const text = typeof c === "string" ? c : Array.isArray(c) && !c.some((x) => x.type === "tool_result")
    ? c.filter((x) => x.type === "text").map((x) => x.text).join("\n")
    : "";
  if (!text.trim()) return null;
  const cmd = text.match(/<command-name>([^<]*)<\/command-name>/);
  if (cmd) {
    const args = text.match(/<command-args>([\s\S]*?)<\/command-args>/);
    return { from: "you", at, text: `${cmd[1]} ${args ? args[1] : ""}`.trim() };
  }
  if (/^\s*<(local-command|task-notification|system-reminder|bash-)/.test(text)) return null;
  return { from: "you", at, text };
}

// What the hover card shows: who sent the last prompt, when, and its first lines.
function preview(p) {
  if (!p) return null;
  const at = p.at ? new Date(p.at) : null;
  const day = at && at.toDateString() !== new Date().toDateString() ? `${at.toDateString().slice(4, 10)} ` : "";
  const time = at ? `${day}${at.toTimeString().slice(0, 5)}` : "";
  const lines = p.text.split("\n").map((l) => l.trimEnd()).filter((l) => l.trim());
  const shown = lines.slice(0, PREVIEW_LINES).map((l) => (l.length > PREVIEW_CHARS ? `${l.slice(0, PREVIEW_CHARS - 1)}…` : l));
  return { you: p.from === "you", from: p.from, time, lines: shown, more: lines.length - shown.length };
}

function card(p, t) {
  const v = preview(p);
  const box = v_flex().w(440).p(12).gap(10).bg(t.popover).border(1).border_color(t.border).rounded(10).shadow_lg();
  if (!v) return box.child(div().text_size(12).text_color(t.muted).child("No prompt yet"));
  return box
    .child(
      h_flex()
        .gap(8)
        .items_center()
        .child(div().text_size(11).text_color(t.dim).child("Last prompt"))
        .child(
          div()
            .px(6)
            .py(1)
            .rounded(4)
            .text_size(11)
            .font_semibold()
            .bg(v.you ? t.accent : t.raised)
            .text_color(v.you ? t.accent_foreground : t.foreground)
            .child(v.you ? "You" : `from ${v.from}`),
        )
        .child(div().flex_1())
        .child(div().text_size(11).text_color(t.dim).child(v.time)),
    )
    .child(
      v_flex()
        .gap(3)
        .pl(10)
        .border_l(2)
        .border_color(v.you ? t.accent : t.border)
        .font_family(settings().font_family)
        .text_size(12)
        .line_height(1.45)
        .text_color(t.foreground)
        .children(v.lines.map((l) => div().whitespace_normal().child(l))),
    )
    .when(v.more > 0, (el) =>
      el.child(div().text_size(11).text_color(t.dim).child(`+${v.more} more line${v.more === 1 ? "" : "s"}`)),
    );
}

export default class ClaudeSessions extends View {
  init(_props, cx) {
    this.sessions = []; // { pid, name, status, cwd }
    this.shellPid = {}; // terminal address -> its shell pid (stable for the terminal's life)
    this.parent = {}; // pid -> ppid, from the last ps
    this.prompts = {}; // sessionId -> { from, at, text }
    this.error = null;
    this.refresh(cx);
    cx.timer.every(POLL_MS, (cx) => this.refresh(cx));
  }

  refresh(cx) {
    cx.spawn(async (cx) => {
      try {
        const dir = `${home()}/.claude/sessions`;
        const files = (await fs.readdir(dir)).filter((f) => f.endsWith(".json"));
        const found = [];
        for (const f of files) {
          try {
            const s = JSON.parse(await fs.readFile(`${dir}/${f}`, "utf8"));
            if (s.nameSource === "user" && s.name) found.push(s);
          } catch (_) {
            // A file mid-write: next poll reads it.
          }
        }

        const ps = await exec("ps", ["-A", "-o", "pid=,ppid=,comm="]);
        const parent = {};
        const claudePids = new Set();
        for (const line of ps.stdout.split("\n")) {
          const m = line.trim().match(/^(\d+)\s+(\d+)\s+(.*)$/);
          if (!m) continue;
          parent[m[1]] = m[2];
          if (/claude/i.test(m[3])) claudePids.add(m[1]);
        }
        this.parent = parent;

        // Session files outlive crashed sessions; keep only pids still running claude.
        this.sessions = found
          .filter((s) => claudePids.has(String(s.pid)))
          .map((s) => ({ pid: String(s.pid), name: s.name, status: s.status, cwd: s.cwd, id: s.sessionId }));

        for (const s of this.sessions) {
          const p = await lastPrompt(s.id, s.cwd);
          if (p) this.prompts[s.id] = p; // none in the tail window: keep the last one found
        }

        const local = agents().filter((a) => a.app === "claude-code" && !a.address.includes("/"));
        const live = new Set(local.map((a) => a.address));
        for (const addr of Object.keys(this.shellPid)) if (!live.has(addr)) delete this.shellPid[addr];
        for (const a of local) {
          if (this.shellPid[a.address]) continue;
          const r = await exec("hc", ["get", a.address, "--json"]);
          const pid = JSON.parse(r.stdout).pid;
          if (pid) this.shellPid[a.address] = String(pid);
        }
        this.error = null;
      } catch (e) {
        this.error = String(e?.message ?? e);
      }
      cx.notify();
    });
  }

  // The Herdr agent whose terminal runs this pid, or null.
  agentFor(pid, byShell) {
    for (let p = pid, hops = 0; p && p !== "1" && hops < 8; p = this.parent[p], hops++) {
      if (byShell[p]) return byShell[p];
    }
    return null;
  }

  render(cx) {
    const t = theme();
    const byShell = {};
    for (const a of agents()) {
      const sp = this.shellPid[a.address];
      if (sp) byShell[sp] = a;
    }

    const rows = this.sessions
      .map((s) => {
        const a = this.agentFor(s.pid, byShell);
        const status = a ? a.status : s.status === "busy" ? "working" : "idle";
        return { ...s, agent: a, status };
      })
      .sort((x, y) => (RANK[x.status] ?? 9) - (RANK[y.status] ?? 9) || x.name.localeCompare(y.name));

    // Groups follow the sidebar's space order; sessions outside Herdr come last.
    const order = spaces().map((s) => s.id);
    const groups = new Map();
    for (const r of rows) {
      const key = r.agent ? r.agent.space : "";
      if (!groups.has(key)) groups.set(key, { key, name: r.agent ? r.agent.space_name : "Outside Herdr", rows: [] });
      groups.get(key).rows.push(r);
    }
    const pos = (k) => (k === "" ? Infinity : order.indexOf(k) === -1 ? order.length : order.indexOf(k));
    const grouped = [...groups.values()].sort((a, b) => pos(a.key) - pos(b.key));

    const color = (st) => t[st] ?? t.unknown;

    return v_flex()
      .id("root")
      .size_full()
      .bg(t.chrome)
      .text_size(13)
      .child(
        h_flex()
          .px(12)
          .py(8)
          .justify_between()
          .items_center()
          .border_b(1)
          .border_color(t.border)
          .child(div().font_semibold().text_color(t.foreground).child("Claude sessions"))
          .child(div().text_color(t.dim).child(String(rows.length))),
      )
      .child(
        v_flex()
          .id("list")
          .flex_1()
          .overflow_y_scrollbar()
          .p(6)
          .gap(2)
          .when(rows.length === 0, (el) =>
            el.child(
              div()
                .p(8)
                .text_color(t.muted)
                .child(this.error ? `Can't read sessions: ${this.error}` : "No named sessions. Name one with /rename."),
            ),
          )
          .children(
            grouped.map((g) =>
              v_flex()
                .id(`g-${g.key || "outside"}`)
                .gap(2)
                .pb(6)
                .child(
                  h_flex()
                    .px(8)
                    .pt(6)
                    .pb(2)
                    .gap(6)
                    .items_center()
                    .text_size(11)
                    .child(div().flex_1().truncate().font_semibold().text_color(t.muted).child(g.name))
                    .child(div().text_color(t.dim).child(String(g.rows.length))),
                )
                .children(g.rows.map((r) => this.row(r, t, color))),
            ),
          ),
      );
  }

  row(r, t, color) {
    const content = card(this.prompts[r.id], t);
    return HoverCard.new(`hc-${r.pid}`)
      .anchor(CARD_ANCHOR)
      .open_delay(350)
      .close_delay(150)
      .trigger(this.line(r, t, color))
      .content(content);
  }

  line(r, t, color) {
    return h_flex()
      .id(`s-${r.pid}`)
      .gap(8)
      .px(8)
      .py(6)
      .rounded(6)
      .items_center()
      .when(r.agent?.focused, (el) => el.bg(t.selected))
      .hover((s) => s.bg(t.hover))
      .on_click(() => {
        if (r.agent) run("pane.focus", { pane: r.agent.pane });
      })
      .child(div().w(8).h(8).rounded(4).flex_none().bg(color(r.status)))
      .child(
        v_flex()
          .flex_1()
          .min_w(0)
          .child(div().truncate().text_color(t.foreground).child(r.name))
          .child(
            div()
              .truncate()
              .text_size(11)
              .text_color(t.dim)
              .child(r.agent ? `tab ${r.agent.tab_name} · ${r.status}` : r.status),
          ),
      );
  }
}
