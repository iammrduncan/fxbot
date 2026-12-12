import { createContext, useContext, useEffect, useState } from "react";
import { api, go, openBeside, ui } from "@fxbot/app";

const { Button, Header } = ui;
const Demo = createContext(false);
const sections = { fleet: "Fleet", cases: "Cases", sensors: "Sensors", playbooks: "Playbooks", resources: "Resources" };
const levels = ["critical", "high", "medium", "low"];
const words = (value) => typeof value === "string" ? value.replaceAll("_", " ") : value ?? "Unknown";
const yes = (value) => value === true ? "Active" : value === false ? "Off" : words(value);
const number = (value) => Number.isFinite(value) ? value.toLocaleString(undefined, { maximumFractionDigits: 3 }) : "—";
const mb = (bytes) => Number.isFinite(bytes) ? bytes / 1e6 : null;
function timestamp(at) {
  if (typeof at === "string") return at;
  if (!Number.isFinite(at)) return "Time unknown";
  const date = new Date(at < 1e12 ? at * 1000 : at);
  return Number.isFinite(date.getTime()) ? date.toLocaleString() : "Time unknown";
}

function Shield({ className }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" strokeLinecap="round" aria-hidden="true">
      <path d="M12 2 3.5 5.5v5.2C3.5 16 7 20 12 22c5-2 8.5-6 8.5-11.3V5.5L12 2Z" />
      <path d="M7 12h3l1.5-3 2 6 1.5-3h2" />
    </svg>
  );
}

// Fetch only reports in view. Changing a filter, refreshing or leaving cancels the old read.
function useReport(path) {
  const [state, setState] = useState({});
  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    const timeout = setTimeout(() => controller.abort(), 20_000);
    let active = true;
    api(path, { signal }).then(async (response) => {
      const reply = await response.json();
      if (!response.ok || !reply.data || reply.execution_authority !== "none") throw new Error();
      if (active) setState({ ...reply, path });
    }).catch(() => {
      if (active) setState({ path, failed: true });
    }).finally(() => clearTimeout(timeout));
    return () => {
      active = false;
      clearTimeout(timeout);
      controller.abort();
    };
  }, [path]);
  return state.path === path ? state : {};
}

function Report({ path, children }) {
  const state = useReport(path);
  const demo = useContext(Demo);
  if (state.failed || (state.data && state.demo !== demo)) return <p className="sg-note" role="status">Report unavailable. Check the connection and data source, then refresh.</p>;
  if (!state.data) return <p className="sg-note" role="status">Reading report…</p>;
  return <>
    {!demo && (state.data.offline_only || state.data.cases_offline) && (
      <p className="sg-attention" role="status">{state.data.offline_only ? "Offline example or replay." : "Case counts include offline data."}</p>
    )}
    {children(state.data)}
  </>;
}

function Facts({ items }) {
  return <dl className="sg-facts">{Object.entries(items).map(([label, value]) => (
    <div key={label}><dt>{label}</dt><dd>{value}</dd></div>
  ))}</dl>;
}

function Receipt({ audit }) {
  if (!audit) return <p className="sg-note">No inspection receipt reported.</p>;
  return (
    <Facts items={{
      Day: audit.utc_day ?? "Unknown", Inspection: words(audit.trigger_kind),
      Status: words(audit.status), Findings: number(audit.findings_count),
      Chain: audit.chain_ok === true ? "Verified" : audit.chain_ok === false ? "Check failed" : "Unknown",
    }} />
  );
}

function Fleet() {
  return (
    <>
      <h2>Fleet overview</h2>
      <Report path="overview">{(data) => (
        <>
          <p className="sg-note">Report time · {timestamp(data.generated_at)}</p>
          <div className="sg-counts">
            {[
              ["Online sensors", data.online], ["Stale sensors", data.stale],
              ["Recording", data.blackbox_recording], ["Recording gaps", data.recording_gaps],
            ].map(([label, count], i) => (
              <div key={label}><span>{label}</span><strong className={i % 2 && count > 0 ? "sg-attention" : ""}>{number(count)}</strong></div>
            ))}
          </div>
          <Facts items={{ Manager: words(data.manager_status), Collector: words(data.collector_status), Backups: words(data.backup_status),
            Away: yes(data.away), Maintenance: yes(data.maintenance), "Quiet hours": yes(data.quiet_hours), "Coverage gaps": number(data.coverage_gaps) }} />
          {data.blackbox_omitted > 0 && <p className="sg-attention">Storage report omitted {number(data.blackbox_omitted)} sensors.</p>}
          <div className="sg-heading">
            <h3>Open cases</h3>
            <Button variant="outline" size="sm" onClick={() => go("/spudguard/cases")}>View cases</Button>
          </div>
          <div className="sg-levels">{levels.map((level) => (
            <span key={level} data-level={level}>{level} <b>{number(data.open_cases?.[level])}</b></span>
          ))}</div>
          <p className="sg-note">A dash means the source didn't report a value.</p>
        </>
      )}</Report>
      <section>
        <h3>Daily brief</h3>
        <Report path="brief">{(brief) => (
          <>
            <p>{brief.summary ?? "No brief available."}</p>
            <p className="sg-note">{brief.utc_day}</p>
            <h3>{brief.last_audit?.trigger_kind === "quiet_day_auto" ? "Quiet-day inspection" : "Latest inspection"}</h3>
            <Receipt audit={brief.last_audit} />
          </>
        )}</Report>
      </section>
    </>
  );
}

function Evidence({ id }) {
  return <Report path={`case-detail/${encodeURIComponent(id)}`}>{(row) => (
    <div className="sg-evidence">
      <code>{row.event_id}</code>
      <h4>Line 1 · Detection</h4>
      <p>{row.line1?.signature ?? row.line1?.category ?? "No signature reported."}</p>
      <h4>Line 2 · Model assessment</h4>
      <p>{words(row.line2?.status)}{row.line2?.reason && ` — ${row.line2.reason}`}</p>
      {row.line2?.summary_untrusted && <blockquote>{row.line2.summary_untrusted}</blockquote>}
      <h4>Timeline</h4>
      {row.timeline?.length ? <ol>{row.timeline.map(({ at, text }, i) => (
        <li key={i}><span className="sg-note">{timestamp(at)}</span> {text}</li>
      ))}</ol> : <p>No entries reported.</p>}
      <h4>Proposals for review</h4>
      {row.proposed_actions?.length ? row.proposed_actions.map((line, i) => <p key={i}>{line}</p>) : <p>No proposals reported.</p>}
    </div>
  )}</Report>;
}

function Case({ row }) {
  const [open, setOpen] = useState(false);
  const demo = useContext(Demo);
  return (
    <details open={open} onToggle={(event) => setOpen(event.currentTarget.open)}>
      <summary><span data-level={row.severity}>{words(row.severity)}</span> {row.summary ?? row.event_id} · {words(row.state)}
        {!demo && row.offline_only && <b className="sg-attention"> · Offline</b>}
      </summary>
      {open && (row.record_error ? <p role="alert">The record failed its integrity check.</p> : <Evidence id={row.event_id} />)}
    </details>
  );
}

function Cases() {
  const [level, setLevel] = useState("");
  return (
    <>
      <div className="sg-heading">
        <h2>Cases</h2>
        <label>Severity <select value={level} onChange={(e) => setLevel(e.target.value)}>
          <option value="">All</option>
          {levels.map((name) => <option key={name} value={name}>{name}</option>)}
        </select></label>
      </div>
      <p className="sg-note">Up to 100 results. Treat evidence and model text as untrusted. Only an operator can authorize containment.</p>
      <Report path={level ? `cases?severity=${level}` : "cases"}>{({ cases }) => cases?.length
        ? <div className="sg-list">{cases.map((row) => <Case key={row.event_id} row={row} />)}</div>
        : <p>No matching cases reported.</p>}
      </Report>
    </>
  );
}

function Meter({ label, value, limit, unit }) {
  const known = Number.isFinite(value) && Number.isFinite(limit) && limit > 0;
  const text = `${number(value)} / ${number(limit)} ${unit}`;
  return (
    <div className="sg-meter">
      <div><span>{label}</span><span>{text}</span></div>
      {known ? <progress aria-label={label} aria-valuetext={text} max={limit} value={Math.min(value, limit)} data-over={value > limit} /> : <span className="sg-note">Incomplete reading</span>}
      {known && value > limit && <span className="sg-attention">Over budget</span>}
    </div>
  );
}

function Sensors() {
  return (
    <>
      <h2>Sensors</h2>
      <Report path="sensors">{({ sensors }) => sensors?.length ? sensors.map((s, index) => (
        <section key={s.device ?? index}>
          <div className="sg-heading"><h3>{s.label ?? s.device ?? "Unnamed sensor"}</h3><span>{words(s.status)}</span></div>
          <div className="sg-meters">
            <Meter label="RSS" value={mb(s.rss_bytes)} limit={mb(s.rss_target_bytes)} unit="MB" />
            <Meter label="CPU" value={s.cpu_cores} limit={Number.isFinite(s.cpu_budget_millicores) ? s.cpu_budget_millicores / 1000 : null} unit="cores" />
            <Meter label="Black-Box" value={s.used_mib} limit={s.cap_mib} unit="MiB" />
          </div>
          <Facts items={{ "RSS ceiling": `${number(mb(s.rss_ceiling_bytes))} MB`, "Recording": words(s.state), "Ring mode": words(s.mode), Segments: number(s.segments), "Last audit": words(s.last_audit_status) }} />
        </section>
      )) : <p>No sensors reported.</p>}</Report>
      <section>
        <h3>Black-Box storage report</h3>
        <Report path="blackbox-storage">{(data) => (
          <>
            <Receipt audit={data.last_audit} />
            {data.omitted > 0 && <p className="sg-attention">Omitted sensors · {number(data.omitted)}</p>}
            <details>
              <summary>Storage by sensor · {number(data.sensors?.length)}</summary>
              {data.sensors?.map((sensor, index) => (
                <div key={sensor.device ?? index}>
                  <h4>{sensor.label ?? sensor.device ?? "Unnamed sensor"}</h4>
                  <Meter label="Storage" value={sensor.used_mib} limit={sensor.cap_mib} unit="MiB" />
                  <Facts items={{ Recording: words(sensor.state), "Ring mode": words(sensor.mode), Segments: number(sensor.segments),
                    "Last audit": words(sensor.last_audit_status), Findings: number(sensor.last_audit_findings) }} />
                </div>
              ))}
            </details>
          </>
        )}</Report>
      </section>
    </>
  );
}

function Policy({ row, title }) {
  const permitted = (values) => values?.length ? values.map(words).join(", ") : "None";
  return <>
    <h4>{title}</h4>
    <Facts items={{ Severity: words(row.severity_floor), "Operator window": `${number(row.owner_window_secs)} s`, "Line 4 mode": words(row.line4_yolo_mode) }} />
    <p>Line 2 · {permitted(row.line2_may_propose)}</p>
    <p>Line 3 · {permitted(row.line3_permitted)}</p>
    <p>Line 4 · {permitted(row.line4_permitted)}</p>
  </>;
}

function Playbooks() {
  const [overrides, setOverrides] = useState(false);
  return (
    <>
      <h2>Playbooks</h2>
      <p className="sg-note">These rules belong to SpudGuard. Bots have no execution authority.</p>
      <Report path="playbooks">{(data) => (
        <>
          <div className="sg-heading">
            <p>{data.playbooks.length} compiled · {data.overrides.length} overrides · {words(data.source)}</p>
            <label><input type="checkbox" checked={overrides} onChange={(e) => setOverrides(e.target.checked)} /> Overrides only</label>
          </div>
          {overrides && !data.overrides.length && <p>No overrides reported.</p>}
          <div className="sg-list">
            {data.playbooks.map((row) => {
              const custom = data.overrides.find((one) => one.scenario_code === row.scenario_code);
              if (overrides && !custom) return null;
              return (
                <details key={row.scenario_code}>
                  <summary>{words(row.scenario_code)} {custom && <b>· Override</b>}</summary>
                  <Policy title="Compiled floor" row={row} />
                  {custom && <Policy title={custom.enabled ? "Override" : "Disabled by override"} row={custom} />}
                </details>
              );
            })}
          </div>
          {data.advisory_scenarios?.length > 0 && <section><h3>Advisory scenarios</h3>
            {data.advisory_scenarios.map((item) => <p key={item.code}>{item.code} · {words(item.severity_floor)}</p>)}
          </section>}
        </>
      )}</Report>
    </>
  );
}

function Snippet({ title, text }) {
  const [feedback, setFeedback] = useState("");
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setFeedback("Copied");
    } catch {
      setFeedback("Select the text to copy it.");
    }
  };
  return <>
    <div className="sg-heading">
      <h4>{title}</h4>
      <span className="sg-note" role="status">{feedback}</span>
      <Button variant="outline" size="sm" onClick={copy} aria-label={`Copy ${title}`}>Copy</Button>
    </div>
    <pre><code>{text}</code></pre>
  </>;
}

function Resources() {
  const [path, setPath] = useState("render-resource-dropin");
  function preview(event) {
    event.preventDefault();
    setPath(`render-resource-dropin?${new URLSearchParams(new FormData(event.currentTarget))}`);
  }
  return (
    <>
      <h2>Resources</h2>
      <Report path="resources">{(data) => <Facts items={{ "Program threads": number(data.threads), "Program RAM": `${number(mb(data.ram_bytes))} MB`, "Reported sensors": number(data.sensors?.length) }} />}</Report>
      <section>
        <h3>Preview a sensor configuration</h3>
        <p className="sg-note">For review on one host. This page writes no files and changes no limits.</p>
        <form className="sg-fields" onSubmit={preview}>
          <label>Memory in bytes<input required type="number" name="memory_bytes" min="16000000" max="40000000" defaultValue="32000000" /></label>
          <label>CPU percentage<input required type="number" name="cpu_percent" min="1" max="50" defaultValue="50" /></label>
          <label>Black-Box MiB<input required type="number" name="blackbox_mib" min="16" max="10240" defaultValue="5120" /></label>
          <Button type="submit">Preview</Button>
        </form>
        <Report path={path}>{(data) => <>
          {data.above_target && <p className="sg-attention">Above the design target. Record the measured reason before rollout.</p>}
          <p>{data.review}</p>
          <Snippet title="systemd drop-in" text={data.systemd} />
          <Snippet title="Black-Box configuration" text={data.blackbox} />
        </>}</Report>
      </section>
    </>
  );
}

function Content({ section }) {
  const status = useReport("status");
  const View = { fleet: Fleet, cases: Cases, sensors: Sensors, playbooks: Playbooks, resources: Resources }[section];
  if (status.failed) return (
    <section>
      <h2>SpudGuard is unavailable</h2>
      <p role="alert">Check the installed helper or private door, then refresh.</p>
      <p>For a synthetic fleet, set demo to true in the plugin settings and use the same mode on the door.</p>
      <Button variant="outline" onClick={() => go("/settings/plugins/spudguard")}>Open settings</Button>
    </section>
  );
  if (!status.data) return <p role="status">Connecting to SpudGuard…</p>;
  return (
    <>
      <div className="sg-heading sg-status">
        <span><b>{status.demo ? "Demo · Synthetic fleet" : "SpudGuard helper"}</b> · {status.data.connection} connected · {status.data.mode}</span>
        <Button size="sm" variant="ghost" onClick={() => go("/settings/plugins/spudguard")}>Settings</Button>
      </div>
      <Demo.Provider value={status.demo}><View /></Demo.Provider>
    </>
  );
}

function Screen({ params }) {
  const section = Object.hasOwn(sections, params.section) ? params.section : "fleet";
  const [revision, setRevision] = useState(0);
  return (
    <div className="sg-screen">
      <Header title="SpudGuard">
        <Button size="sm" variant="outline" onClick={() => setRevision((n) => n + 1)}>Refresh</Button>
      </Header>
      <div className="sg-scroll">
        <div className="sg-page">
          <nav aria-label="SpudGuard">
            {Object.entries(sections).map(([key, title]) => (
              <button key={key} aria-current={section === key ? "page" : undefined} onClick={() => go(`/spudguard/${key}`)}>{title}</button>
            ))}
          </nav>
          <Content key={revision} section={section} />
        </div>
      </div>
    </div>
  );
}

// A chat may hold just the start of a long result. Never treat a clipped report as complete.
function Result({ call }) {
  const tool = call.name.replace(/^spudguard_/, "");
  const page = { cases: "cases", case_detail: "cases", export_case: "cases", sensors: "sensors", blackbox_storage: "sensors",
    blackbox_audit: "sensors", resources: "resources", render_resource_dropin: "resources", playbooks: "playbooks", playbook_diff: "playbooks" }[tool] ?? "fleet";
  let reply;
  try { reply = JSON.parse(call.output); } catch {}
  const data = reply?.execution_authority === "none" && reply.data;
  let summary = "Report ready";
  if (!call.done) summary = "Waiting for SpudGuard…";
  else if (call.error) summary = "Request unsuccessful. Check the call before retrying.";
  else if (!data) summary = "The chat preview is incomplete.";
  else if (tool === "overview") summary = `${number(data.online)} online · ${number(data.stale)} stale · ${number(data.recording_gaps)} recording gaps`;
  else if (tool === "cases") summary = `${number(data.count)} cases in this list`;
  else if (tool === "case_detail") summary = `${words(data.severity)} · ${words(data.state)}`;
  else if (tool === "sensors") summary = `${number(data.sensors?.length)} sensors reported`;
  else if (tool === "status") summary = `${data.connection} connected · ${data.mode}`;
  else if (tool === "blackbox_storage") summary = `${number(data.sensors?.length)} sensors · Latest audit ${words(data.last_audit?.status)}`;
  else if (tool === "brief") summary = `${data.utc_day ?? "Daily brief"} · ${number(data.needs_a_person)} for review`;
  else if (tool === "network_summary") summary = `${number(data.flows)} reported flows · ${number(data.slots_missing)} missing slots`;
  else if (tool === "backups") summary = `${words(data.status)} · Confidence ${words(data.confidence)}`;
  else if (tool === "export_case") summary = `${data.format} dossier prepared for review. Nothing sent.`;
  else if (tool === "playbooks") summary = `${number(data.playbooks?.length)} scenarios · ${number(data.overrides?.length)} overrides`;
  else if (tool === "playbook_diff") summary = `${number(data.proposed?.length)} overrides checked. Nothing installed.`;
  else if (tool === "windows") summary = `Away ${yes(data.away)} · Maintenance ${yes(data.maintenance)} · Quiet hours ${yes(data.quiet_hours)}`;
  else if (tool === "resources") summary = `${number(data.threads)} threads · ${number(mb(data.ram_bytes))} MB program RAM`;
  else if (tool === "readiness") summary = `${words(data.verdict)} · Recovery ${words(data.recovery)} · No authority to act`;
  else if (tool === "blackbox_audit") summary = reply.demo ? "Simulated inspection. No request sent." : "Inspection requested. Check the latest receipt.";
  else if (tool === "propose_window" || tool === "advisory_note") summary = "Draft saved in fxbot. Nothing applied.";
  else if (data.applied === false) summary = "Preview only. Nothing applied.";
  return (
    <div className="sg-result">
      <div><strong>SpudGuard · {words(tool)}{reply?.demo ? " · Demo" : data?.offline_only || data?.cases_offline ? " · Offline" : ""}</strong><p role="status">{summary}</p></div>
      <Button size="sm" variant="outline" onClick={() => openBeside(`/spudguard/${page}`)}>Open {sections[page]}</Button>
    </div>
  );
}

export default function setup(app) {
  app.nav({ label: "SpudGuard", path: "/", icon: Shield });
  app.route("/", Screen);
  app.route("/:section", Screen);
  const names = ["status", "overview", "cases", "case_detail", "sensors", "blackbox_storage", "blackbox_audit", "brief", "network_summary", "backups",
    "export_case", "playbooks", "playbook_diff", "windows", "propose_window", "resources", "render_resource_dropin", "advisory_note", "readiness"];
  for (const name of names) app.toolView(name, Result, { open: ["blackbox_audit", "advisory_note", "propose_window"].includes(name) });
}
