let react = require("react");
let _fxbot_app = require("@fxbot/app");
let react_jsx_runtime = require("react/jsx-runtime");
// fxbot/page.jsx
const { Button, Header } = _fxbot_app.ui;
const Demo = (0, react.createContext)(false);
const sections = {
	fleet: "Fleet",
	cases: "Cases",
	sensors: "Sensors",
	playbooks: "Playbooks",
	resources: "Resources"
};
const levels = [
	"critical",
	"high",
	"medium",
	"low"
];
const words = (value) => typeof value === "string" ? value.replaceAll("_", " ") : value ?? "Unknown";
const yes = (value) => value === true ? "Active" : value === false ? "Off" : words(value);
const number = (value) => Number.isFinite(value) ? value.toLocaleString(void 0, { maximumFractionDigits: 3 }) : "—";
const mb = (bytes) => Number.isFinite(bytes) ? bytes / 1e6 : null;
function timestamp(at) {
	if (typeof at === "string") return at;
	if (!Number.isFinite(at)) return "Time unknown";
	const date = new Date(at < 0xe8d4a51000 ? at * 1e3 : at);
	return Number.isFinite(date.getTime()) ? date.toLocaleString() : "Time unknown";
}
function Shield({ className }) {
	return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("svg", {
		className,
		viewBox: "0 0 24 24",
		fill: "none",
		stroke: "currentColor",
		strokeWidth: "1.8",
		strokeLinejoin: "round",
		strokeLinecap: "round",
		"aria-hidden": "true",
		children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("path", { d: "M12 2 3.5 5.5v5.2C3.5 16 7 20 12 22c5-2 8.5-6 8.5-11.3V5.5L12 2Z" }), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("path", { d: "M7 12h3l1.5-3 2 6 1.5-3h2" })]
	});
}
function useReport(path) {
	const [state, setState] = (0, react.useState)({});
	(0, react.useEffect)(() => {
		const controller = new AbortController();
		const { signal } = controller;
		const timeout = setTimeout(() => controller.abort(), 2e4);
		let active = true;
		(0, _fxbot_app.api)(path, { signal }).then(async (response) => {
			const reply = await response.json();
			if (!response.ok || !reply.data || reply.execution_authority !== "none") throw new Error();
			if (active) setState({
				...reply,
				path
			});
		}).catch(() => {
			if (active) setState({
				path,
				failed: true
			});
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
	const demo = (0, react.useContext)(Demo);
	if (state.failed || state.data && state.demo !== demo) return /* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
		className: "sg-note",
		role: "status",
		children: "Report unavailable. Check the connection and data source, then refresh."
	});
	if (!state.data) return /* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
		className: "sg-note",
		role: "status",
		children: "Reading report…"
	});
	return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)(react_jsx_runtime.Fragment, { children: [!demo && (state.data.offline_only || state.data.cases_offline) && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
		className: "sg-attention",
		role: "status",
		children: state.data.offline_only ? "Offline example or replay." : "Case counts include offline data."
	}), children(state.data)] });
}
function Facts({ items }) {
	return /* @__PURE__ */ (0, react_jsx_runtime.jsx)("dl", {
		className: "sg-facts",
		children: Object.entries(items).map(([label, value]) => /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", { children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("dt", { children: label }), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("dd", { children: value })] }, label))
	});
}
function Receipt({ audit }) {
	if (!audit) return /* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
		className: "sg-note",
		children: "No inspection receipt reported."
	});
	return /* @__PURE__ */ (0, react_jsx_runtime.jsx)(Facts, { items: {
		Day: audit.utc_day ?? "Unknown",
		Inspection: words(audit.trigger_kind),
		Status: words(audit.status),
		Findings: number(audit.findings_count),
		Chain: audit.chain_ok === true ? "Verified" : audit.chain_ok === false ? "Check failed" : "Unknown"
	} });
}
function Fleet() {
	return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)(react_jsx_runtime.Fragment, { children: [
		/* @__PURE__ */ (0, react_jsx_runtime.jsx)("h2", { children: "Fleet overview" }),
		/* @__PURE__ */ (0, react_jsx_runtime.jsx)(Report, {
			path: "overview",
			children: (data) => /* @__PURE__ */ (0, react_jsx_runtime.jsxs)(react_jsx_runtime.Fragment, { children: [
				/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("p", {
					className: "sg-note",
					children: ["Report time · ", timestamp(data.generated_at)]
				}),
				/* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
					className: "sg-counts",
					children: [
						["Online sensors", data.online],
						["Stale sensors", data.stale],
						["Recording", data.blackbox_recording],
						["Recording gaps", data.recording_gaps]
					].map(([label, count], i) => /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", { children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", { children: label }), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("strong", {
						className: i % 2 && count > 0 ? "sg-attention" : "",
						children: number(count)
					})] }, label))
				}),
				/* @__PURE__ */ (0, react_jsx_runtime.jsx)(Facts, { items: {
					Manager: words(data.manager_status),
					Collector: words(data.collector_status),
					Backups: words(data.backup_status),
					Away: yes(data.away),
					Maintenance: yes(data.maintenance),
					"Quiet hours": yes(data.quiet_hours),
					"Coverage gaps": number(data.coverage_gaps)
				} }),
				data.blackbox_omitted > 0 && /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("p", {
					className: "sg-attention",
					children: [
						"Storage report omitted ",
						number(data.blackbox_omitted),
						" sensors."
					]
				}),
				/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
					className: "sg-heading",
					children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("h3", { children: "Open cases" }), /* @__PURE__ */ (0, react_jsx_runtime.jsx)(Button, {
						variant: "outline",
						size: "sm",
						onClick: () => (0, _fxbot_app.go)("/spudguard/cases"),
						children: "View cases"
					})]
				}),
				/* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
					className: "sg-levels",
					children: levels.map((level) => /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", {
						"data-level": level,
						children: [
							level,
							" ",
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)("b", { children: number(data.open_cases?.[level]) })
						]
					}, level))
				}),
				/* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
					className: "sg-note",
					children: "A dash means the source didn't report a value."
				})
			] })
		}),
		/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("section", { children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("h3", { children: "Daily brief" }), /* @__PURE__ */ (0, react_jsx_runtime.jsx)(Report, {
			path: "brief",
			children: (brief) => /* @__PURE__ */ (0, react_jsx_runtime.jsxs)(react_jsx_runtime.Fragment, { children: [
				/* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", { children: brief.summary ?? "No brief available." }),
				/* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
					className: "sg-note",
					children: brief.utc_day
				}),
				/* @__PURE__ */ (0, react_jsx_runtime.jsx)("h3", { children: brief.last_audit?.trigger_kind === "quiet_day_auto" ? "Quiet-day inspection" : "Latest inspection" }),
				/* @__PURE__ */ (0, react_jsx_runtime.jsx)(Receipt, { audit: brief.last_audit })
			] })
		})] })
	] });
}
function Evidence({ id }) {
	return /* @__PURE__ */ (0, react_jsx_runtime.jsx)(Report, {
		path: `case-detail/${encodeURIComponent(id)}`,
		children: (row) => /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
			className: "sg-evidence",
			children: [
				/* @__PURE__ */ (0, react_jsx_runtime.jsx)("code", { children: row.event_id }),
				/* @__PURE__ */ (0, react_jsx_runtime.jsx)("h4", { children: "Line 1 · Detection" }),
				/* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", { children: row.line1?.signature ?? row.line1?.category ?? "No signature reported." }),
				/* @__PURE__ */ (0, react_jsx_runtime.jsx)("h4", { children: "Line 2 · Model assessment" }),
				/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("p", { children: [words(row.line2?.status), row.line2?.reason && ` — ${row.line2.reason}`] }),
				row.line2?.summary_untrusted && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("blockquote", { children: row.line2.summary_untrusted }),
				/* @__PURE__ */ (0, react_jsx_runtime.jsx)("h4", { children: "Timeline" }),
				row.timeline?.length ? /* @__PURE__ */ (0, react_jsx_runtime.jsx)("ol", { children: row.timeline.map(({ at, text }, i) => /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("li", { children: [
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
						className: "sg-note",
						children: timestamp(at)
					}),
					" ",
					text
				] }, i)) }) : /* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", { children: "No entries reported." }),
				/* @__PURE__ */ (0, react_jsx_runtime.jsx)("h4", { children: "Proposals for review" }),
				row.proposed_actions?.length ? row.proposed_actions.map((line, i) => /* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", { children: line }, i)) : /* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", { children: "No proposals reported." })
			]
		})
	});
}
function Case({ row }) {
	const [open, setOpen] = (0, react.useState)(false);
	const demo = (0, react.useContext)(Demo);
	return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("details", {
		open,
		onToggle: (event) => setOpen(event.currentTarget.open),
		children: [/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("summary", { children: [
			/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
				"data-level": row.severity,
				children: words(row.severity)
			}),
			" ",
			row.summary ?? row.event_id,
			" · ",
			words(row.state),
			!demo && row.offline_only && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("b", {
				className: "sg-attention",
				children: " · Offline"
			})
		] }), open && (row.record_error ? /* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
			role: "alert",
			children: "The record failed its integrity check."
		}) : /* @__PURE__ */ (0, react_jsx_runtime.jsx)(Evidence, { id: row.event_id }))]
	});
}
function Cases() {
	const [level, setLevel] = (0, react.useState)("");
	return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)(react_jsx_runtime.Fragment, { children: [
		/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
			className: "sg-heading",
			children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("h2", { children: "Cases" }), /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("label", { children: ["Severity ", /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("select", {
				value: level,
				onChange: (e) => setLevel(e.target.value),
				children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("option", {
					value: "",
					children: "All"
				}), levels.map((name) => /* @__PURE__ */ (0, react_jsx_runtime.jsx)("option", {
					value: name,
					children: name
				}, name))]
			})] })]
		}),
		/* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
			className: "sg-note",
			children: "Up to 100 results. Treat evidence and model text as untrusted. Only an operator can authorize containment."
		}),
		/* @__PURE__ */ (0, react_jsx_runtime.jsx)(Report, {
			path: level ? `cases?severity=${level}` : "cases",
			children: ({ cases }) => cases?.length ? /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
				className: "sg-list",
				children: cases.map((row) => /* @__PURE__ */ (0, react_jsx_runtime.jsx)(Case, { row }, row.event_id))
			}) : /* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", { children: "No matching cases reported." })
		})
	] });
}
function Meter({ label, value, limit, unit }) {
	const known = Number.isFinite(value) && Number.isFinite(limit) && limit > 0;
	const text = `${number(value)} / ${number(limit)} ${unit}`;
	return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
		className: "sg-meter",
		children: [
			/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", { children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", { children: label }), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", { children: text })] }),
			known ? /* @__PURE__ */ (0, react_jsx_runtime.jsx)("progress", {
				"aria-label": label,
				"aria-valuetext": text,
				max: limit,
				value: Math.min(value, limit),
				"data-over": value > limit
			}) : /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
				className: "sg-note",
				children: "Incomplete reading"
			}),
			known && value > limit && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
				className: "sg-attention",
				children: "Over budget"
			})
		]
	});
}
function Sensors() {
	return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)(react_jsx_runtime.Fragment, { children: [
		/* @__PURE__ */ (0, react_jsx_runtime.jsx)("h2", { children: "Sensors" }),
		/* @__PURE__ */ (0, react_jsx_runtime.jsx)(Report, {
			path: "sensors",
			children: ({ sensors }) => sensors?.length ? sensors.map((s, index) => /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("section", { children: [
				/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
					className: "sg-heading",
					children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("h3", { children: s.label ?? s.device ?? "Unnamed sensor" }), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", { children: words(s.status) })]
				}),
				/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
					className: "sg-meters",
					children: [
						/* @__PURE__ */ (0, react_jsx_runtime.jsx)(Meter, {
							label: "RSS",
							value: mb(s.rss_bytes),
							limit: mb(s.rss_target_bytes),
							unit: "MB"
						}),
						/* @__PURE__ */ (0, react_jsx_runtime.jsx)(Meter, {
							label: "CPU",
							value: s.cpu_cores,
							limit: Number.isFinite(s.cpu_budget_millicores) ? s.cpu_budget_millicores / 1e3 : null,
							unit: "cores"
						}),
						/* @__PURE__ */ (0, react_jsx_runtime.jsx)(Meter, {
							label: "Black-Box",
							value: s.used_mib,
							limit: s.cap_mib,
							unit: "MiB"
						})
					]
				}),
				/* @__PURE__ */ (0, react_jsx_runtime.jsx)(Facts, { items: {
					"RSS ceiling": `${number(mb(s.rss_ceiling_bytes))} MB`,
					"Recording": words(s.state),
					"Ring mode": words(s.mode),
					Segments: number(s.segments),
					"Last audit": words(s.last_audit_status)
				} })
			] }, s.device ?? index)) : /* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", { children: "No sensors reported." })
		}),
		/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("section", { children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("h3", { children: "Black-Box storage report" }), /* @__PURE__ */ (0, react_jsx_runtime.jsx)(Report, {
			path: "blackbox-storage",
			children: (data) => /* @__PURE__ */ (0, react_jsx_runtime.jsxs)(react_jsx_runtime.Fragment, { children: [
				/* @__PURE__ */ (0, react_jsx_runtime.jsx)(Receipt, { audit: data.last_audit }),
				data.omitted > 0 && /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("p", {
					className: "sg-attention",
					children: ["Omitted sensors · ", number(data.omitted)]
				}),
				/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("details", { children: [/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("summary", { children: ["Storage by sensor · ", number(data.sensors?.length)] }), data.sensors?.map((sensor, index) => /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", { children: [
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)("h4", { children: sensor.label ?? sensor.device ?? "Unnamed sensor" }),
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)(Meter, {
						label: "Storage",
						value: sensor.used_mib,
						limit: sensor.cap_mib,
						unit: "MiB"
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)(Facts, { items: {
						Recording: words(sensor.state),
						"Ring mode": words(sensor.mode),
						Segments: number(sensor.segments),
						"Last audit": words(sensor.last_audit_status),
						Findings: number(sensor.last_audit_findings)
					} })
				] }, sensor.device ?? index))] })
			] })
		})] })
	] });
}
function Policy({ row, title }) {
	const permitted = (values) => values?.length ? values.map(words).join(", ") : "None";
	return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)(react_jsx_runtime.Fragment, { children: [
		/* @__PURE__ */ (0, react_jsx_runtime.jsx)("h4", { children: title }),
		/* @__PURE__ */ (0, react_jsx_runtime.jsx)(Facts, { items: {
			Severity: words(row.severity_floor),
			"Operator window": `${number(row.owner_window_secs)} s`,
			"Line 4 mode": words(row.line4_yolo_mode)
		} }),
		/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("p", { children: ["Line 2 · ", permitted(row.line2_may_propose)] }),
		/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("p", { children: ["Line 3 · ", permitted(row.line3_permitted)] }),
		/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("p", { children: ["Line 4 · ", permitted(row.line4_permitted)] })
	] });
}
function Playbooks() {
	const [overrides, setOverrides] = (0, react.useState)(false);
	return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)(react_jsx_runtime.Fragment, { children: [
		/* @__PURE__ */ (0, react_jsx_runtime.jsx)("h2", { children: "Playbooks" }),
		/* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
			className: "sg-note",
			children: "These rules belong to SpudGuard. Bots have no execution authority."
		}),
		/* @__PURE__ */ (0, react_jsx_runtime.jsx)(Report, {
			path: "playbooks",
			children: (data) => /* @__PURE__ */ (0, react_jsx_runtime.jsxs)(react_jsx_runtime.Fragment, { children: [
				/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
					className: "sg-heading",
					children: [/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("p", { children: [
						data.playbooks.length,
						" compiled · ",
						data.overrides.length,
						" overrides · ",
						words(data.source)
					] }), /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("label", { children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("input", {
						type: "checkbox",
						checked: overrides,
						onChange: (e) => setOverrides(e.target.checked)
					}), " Overrides only"] })]
				}),
				overrides && !data.overrides.length && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", { children: "No overrides reported." }),
				/* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
					className: "sg-list",
					children: data.playbooks.map((row) => {
						const custom = data.overrides.find((one) => one.scenario_code === row.scenario_code);
						if (overrides && !custom) return null;
						return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("details", { children: [
							/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("summary", { children: [
								words(row.scenario_code),
								" ",
								custom && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("b", { children: "· Override" })
							] }),
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)(Policy, {
								title: "Compiled floor",
								row
							}),
							custom && /* @__PURE__ */ (0, react_jsx_runtime.jsx)(Policy, {
								title: custom.enabled ? "Override" : "Disabled by override",
								row: custom
							})
						] }, row.scenario_code);
					})
				}),
				data.advisory_scenarios?.length > 0 && /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("section", { children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("h3", { children: "Advisory scenarios" }), data.advisory_scenarios.map((item) => /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("p", { children: [
					item.code,
					" · ",
					words(item.severity_floor)
				] }, item.code))] })
			] })
		})
	] });
}
function Snippet({ title, text }) {
	const [feedback, setFeedback] = (0, react.useState)("");
	const copy = async () => {
		try {
			await navigator.clipboard.writeText(text);
			setFeedback("Copied");
		} catch {
			setFeedback("Select the text to copy it.");
		}
	};
	return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)(react_jsx_runtime.Fragment, { children: [/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
		className: "sg-heading",
		children: [
			/* @__PURE__ */ (0, react_jsx_runtime.jsx)("h4", { children: title }),
			/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
				className: "sg-note",
				role: "status",
				children: feedback
			}),
			/* @__PURE__ */ (0, react_jsx_runtime.jsx)(Button, {
				variant: "outline",
				size: "sm",
				onClick: copy,
				"aria-label": `Copy ${title}`,
				children: "Copy"
			})
		]
	}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("pre", { children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)("code", { children: text }) })] });
}
function Resources() {
	const [path, setPath] = (0, react.useState)("render-resource-dropin");
	function preview(event) {
		event.preventDefault();
		setPath(`render-resource-dropin?${new URLSearchParams(new FormData(event.currentTarget))}`);
	}
	return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)(react_jsx_runtime.Fragment, { children: [
		/* @__PURE__ */ (0, react_jsx_runtime.jsx)("h2", { children: "Resources" }),
		/* @__PURE__ */ (0, react_jsx_runtime.jsx)(Report, {
			path: "resources",
			children: (data) => /* @__PURE__ */ (0, react_jsx_runtime.jsx)(Facts, { items: {
				"Program threads": number(data.threads),
				"Program RAM": `${number(mb(data.ram_bytes))} MB`,
				"Reported sensors": number(data.sensors?.length)
			} })
		}),
		/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("section", { children: [
			/* @__PURE__ */ (0, react_jsx_runtime.jsx)("h3", { children: "Preview a sensor configuration" }),
			/* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
				className: "sg-note",
				children: "For review on one host. This page writes no files and changes no limits."
			}),
			/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("form", {
				className: "sg-fields",
				onSubmit: preview,
				children: [
					/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("label", { children: ["Memory in bytes", /* @__PURE__ */ (0, react_jsx_runtime.jsx)("input", {
						required: true,
						type: "number",
						name: "memory_bytes",
						min: "16000000",
						max: "40000000",
						defaultValue: "32000000"
					})] }),
					/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("label", { children: ["CPU percentage", /* @__PURE__ */ (0, react_jsx_runtime.jsx)("input", {
						required: true,
						type: "number",
						name: "cpu_percent",
						min: "1",
						max: "50",
						defaultValue: "50"
					})] }),
					/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("label", { children: ["Black-Box MiB", /* @__PURE__ */ (0, react_jsx_runtime.jsx)("input", {
						required: true,
						type: "number",
						name: "blackbox_mib",
						min: "16",
						max: "10240",
						defaultValue: "5120"
					})] }),
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)(Button, {
						type: "submit",
						children: "Preview"
					})
				]
			}),
			/* @__PURE__ */ (0, react_jsx_runtime.jsx)(Report, {
				path,
				children: (data) => /* @__PURE__ */ (0, react_jsx_runtime.jsxs)(react_jsx_runtime.Fragment, { children: [
					data.above_target && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
						className: "sg-attention",
						children: "Above the design target. Record the measured reason before rollout."
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", { children: data.review }),
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)(Snippet, {
						title: "systemd drop-in",
						text: data.systemd
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)(Snippet, {
						title: "Black-Box configuration",
						text: data.blackbox
					})
				] })
			})
		] })
	] });
}
function Content({ section }) {
	const status = useReport("status");
	const View = {
		fleet: Fleet,
		cases: Cases,
		sensors: Sensors,
		playbooks: Playbooks,
		resources: Resources
	}[section];
	if (status.failed) return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("section", { children: [
		/* @__PURE__ */ (0, react_jsx_runtime.jsx)("h2", { children: "SpudGuard is unavailable" }),
		/* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
			role: "alert",
			children: "Check the installed helper or private door, then refresh."
		}),
		/* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", { children: "For a synthetic fleet, set demo to true in the plugin settings and use the same mode on the door." }),
		/* @__PURE__ */ (0, react_jsx_runtime.jsx)(Button, {
			variant: "outline",
			onClick: () => (0, _fxbot_app.go)("/settings/plugins/spudguard"),
			children: "Open settings"
		})
	] });
	if (!status.data) return /* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
		role: "status",
		children: "Connecting to SpudGuard…"
	});
	return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)(react_jsx_runtime.Fragment, { children: [/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
		className: "sg-heading sg-status",
		children: [/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", { children: [
			/* @__PURE__ */ (0, react_jsx_runtime.jsx)("b", { children: status.demo ? "Demo · Synthetic fleet" : "SpudGuard helper" }),
			" · ",
			status.data.connection,
			" connected · ",
			status.data.mode
		] }), /* @__PURE__ */ (0, react_jsx_runtime.jsx)(Button, {
			size: "sm",
			variant: "ghost",
			onClick: () => (0, _fxbot_app.go)("/settings/plugins/spudguard"),
			children: "Settings"
		})]
	}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)(Demo.Provider, {
		value: status.demo,
		children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)(View, {})
	})] });
}
function Screen({ params }) {
	const section = Object.hasOwn(sections, params.section) ? params.section : "fleet";
	const [revision, setRevision] = (0, react.useState)(0);
	return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
		className: "sg-screen",
		children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)(Header, {
			title: "SpudGuard",
			children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)(Button, {
				size: "sm",
				variant: "outline",
				onClick: () => setRevision((n) => n + 1),
				children: "Refresh"
			})
		}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
			className: "sg-scroll",
			children: /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
				className: "sg-page",
				children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("nav", {
					"aria-label": "SpudGuard",
					children: Object.entries(sections).map(([key, title]) => /* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
						"aria-current": section === key ? "page" : void 0,
						onClick: () => (0, _fxbot_app.go)(`/spudguard/${key}`),
						children: title
					}, key))
				}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)(Content, { section }, revision)]
			})
		})]
	});
}
function Result({ call }) {
	const tool = call.name.replace(/^spudguard_/, "");
	const page = {
		cases: "cases",
		case_detail: "cases",
		export_case: "cases",
		sensors: "sensors",
		blackbox_storage: "sensors",
		blackbox_audit: "sensors",
		resources: "resources",
		render_resource_dropin: "resources",
		playbooks: "playbooks",
		playbook_diff: "playbooks"
	}[tool] ?? "fleet";
	let reply;
	try {
		reply = JSON.parse(call.output);
	} catch {}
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
	return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
		className: "sg-result",
		children: [/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", { children: [/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("strong", { children: [
			"SpudGuard · ",
			words(tool),
			reply?.demo ? " · Demo" : data?.offline_only || data?.cases_offline ? " · Offline" : ""
		] }), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
			role: "status",
			children: summary
		})] }), /* @__PURE__ */ (0, react_jsx_runtime.jsxs)(Button, {
			size: "sm",
			variant: "outline",
			onClick: () => (0, _fxbot_app.openBeside)(`/spudguard/${page}`),
			children: ["Open ", sections[page]]
		})]
	});
}
function setup(app) {
	app.nav({
		label: "SpudGuard",
		path: "/",
		icon: Shield
	});
	app.route("/", Screen);
	app.route("/:section", Screen);
	for (const name of [
		"status",
		"overview",
		"cases",
		"case_detail",
		"sensors",
		"blackbox_storage",
		"blackbox_audit",
		"brief",
		"network_summary",
		"backups",
		"export_case",
		"playbooks",
		"playbook_diff",
		"windows",
		"propose_window",
		"resources",
		"render_resource_dropin",
		"advisory_note",
		"readiness"
	]) app.toolView(name, Result, { open: [
		"blackbox_audit",
		"advisory_note",
		"propose_window"
	].includes(name) });
}
module.exports = setup;
