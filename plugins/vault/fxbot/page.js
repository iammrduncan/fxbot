let react = require("react");
let _fxbot_app = require("@fxbot/app");
let react_jsx_runtime = require("react/jsx-runtime");
// fxbot/page.jsx
async function call(path, method = "GET", body) {
	const res = await (0, _fxbot_app.api)(path, {
		method,
		...body ? {
			headers: { "content-type": "application/json" },
			body: JSON.stringify(body)
		} : {}
	});
	const answer = await res.json().catch(() => ({}));
	if (!res.ok) throw new Error(answer.error ?? `HTTP ${res.status}`);
	return answer;
}
let asks = [];
let busy = false;
let timer = null;
let reads = 0;
const listeners = /* @__PURE__ */ new Set();
async function read() {
	clearTimeout(timer);
	timer = null;
	const mine = ++reads;
	if (document.visibilityState === "visible") {
		const next = await (0, _fxbot_app.api)("asks", { signal: AbortSignal.timeout(1e4) }).then((res) => res.ok ? res.json() : null, () => null);
		if (next && mine === reads) asks = next, listeners.forEach((listen) => listen());
	}
	if (mine !== reads) return;
	timer = listeners.size ? setTimeout(read, busy || asks.length ? 3e3 : 15e3) : null;
}
const subscribe = (listen) => {
	listeners.add(listen);
	if (!timer) read();
	return () => void listeners.delete(listen);
};
document.addEventListener("visibilitychange", () => document.visibilityState === "visible" && listeners.size && void read());
function useAsks() {
	const working = Boolean((0, _fxbot_app.useBots)()?.some((bot) => bot.busy));
	(0, react.useEffect)(() => {
		const started = working && !busy;
		busy = working;
		if (started) read();
	}, [working]);
	return (0, react.useSyncExternalStore)(subscribe, () => asks);
}
const kinds = {
	login: {
		label: "Login",
		fields: [["username", "Username"], [
			"password",
			"Password",
			true
		]]
	},
	card: {
		label: "Card",
		fields: [
			["name", "Name on card"],
			[
				"number",
				"Number",
				true
			],
			[
				"expiry",
				"Expiry (MM/YY)",
				true
			],
			[
				"cvc",
				"Security code",
				true
			]
		]
	},
	contact: {
		label: "Contact details",
		fields: [
			["name", "Name"],
			["email", "Email"],
			["phone", "Phone"],
			[
				"address",
				"Address",
				false,
				true
			]
		]
	},
	key: {
		label: "Key",
		fields: [["variable", "Variable, such as GITHUB_TOKEN"], [
			"value",
			"Key",
			true
		]]
	},
	code: {
		label: "One-time code",
		fields: [[
			"code",
			"Code",
			true
		]]
	}
};
const hostOf = (site) => {
	try {
		return new URL(site).host;
	} catch {
		return site;
	}
};
const lines = (text) => text.split(/[\n,]/).map((line) => line.trim()).filter(Boolean);
function Field({ id, label, secret, multiline, value, onChange, placeholder }) {
	const [seen, setSeen] = (0, react.useState)(false);
	return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("label", {
		className: "grid gap-1",
		htmlFor: id,
		children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
			className: "text-xs text-muted-foreground",
			children: label
		}), multiline ? /* @__PURE__ */ (0, react_jsx_runtime.jsx)(_fxbot_app.ui.Textarea, {
			id,
			value,
			rows: 3,
			onChange: (e) => onChange(e.target.value),
			placeholder
		}) : /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", {
			className: "flex items-center gap-2",
			children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)(_fxbot_app.ui.Input, {
				id,
				className: "flex-1",
				type: secret && !seen ? "password" : "text",
				autoComplete: "off",
				spellCheck: false,
				value,
				onChange: (e) => onChange(e.target.value),
				placeholder
			}), secret && /* @__PURE__ */ (0, react_jsx_runtime.jsx)(_fxbot_app.ui.Button, {
				type: "button",
				size: "xs",
				variant: "ghost",
				onClick: () => setSeen(!seen),
				children: seen ? "Hide" : "Show"
			})]
		})]
	});
}
function Form({ ask, name }) {
	const [values, setValues] = (0, react.useState)(() => ask.variable ? { variable: ask.variable } : {});
	const [site, setSite] = (0, react.useState)(ask.site);
	const [hosts, setHosts] = (0, react.useState)(ask.kind === "key" && ask.site ? hostOf(ask.site) : "");
	const [save, setSave] = (0, react.useState)(ask.kind !== "card");
	const [as, setAs] = (0, react.useState)(ask.name);
	const [use, setUse] = (0, react.useState)("");
	const [error, setError] = (0, react.useState)("");
	const [sent, setSent] = (0, react.useState)(false);
	const send = (body) => {
		setError("");
		setSent(true);
		call(`asks/${ask.id}`, "POST", body).then(() => void read(), (e) => (setError(e.message), setSent(false)));
	};
	const fill = () => send(use ? {
		answer: "fill",
		use
	} : {
		answer: "fill",
		values,
		save,
		name: as,
		...ask.kind === "login" ? { sites: lines(site) } : ask.kind === "key" ? { sites: lines(hosts) } : {}
	});
	const kind = kinds[ask.kind];
	const host = ask.site ? hostOf(ask.site) : "";
	const heading = {
		login: `${name} asks for a login${host ? ` for ${host}` : ""}`,
		card: `${name} asks for a card`,
		contact: `${name} asks for contact details`,
		key: `${name} asks for a key${ask.variable ? `, ${ask.variable}` : ""}`,
		code: `${name} asks for a one-time code${host ? ` for ${host}` : ""}`
	}[ask.kind];
	const into = ask.fill ? host || "the page it has open" : "";
	const where = ask.kind === "code" ? `This goes into ${into}, and isn't kept. ${name} doesn't see what you type.` : ask.kind === "contact" ? `${save || use ? "This goes into the vault" : "This stays in this chat for a day"}, and ${name} can read it.` : `${use || save ? into ? `This goes into ${into} and the vault.` : "This goes into the vault." : into ? `This goes into ${into}, and stays for this chat only.` : "This stays for this chat only, for a day."} ${name} doesn't see what you type.`;
	return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("section", {
		className: "grid gap-2 rounded-lg border bg-background p-3 text-sm",
		"aria-label": heading,
		children: [
			/* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
				className: "font-medium",
				style: { overflowWrap: "anywhere" },
				children: heading
			}),
			/* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
				style: { overflowWrap: "anywhere" },
				children: ask.why
			}),
			/* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
				className: "text-muted-foreground",
				children: where
			}),
			ask.saved.length > 0 && /* @__PURE__ */ (0, react_jsx_runtime.jsxs)(_fxbot_app.ui.NativeSelect, {
				"aria-label": "Use one you saved",
				className: "w-full",
				value: use,
				onChange: (e) => setUse(e.target.value),
				children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)(_fxbot_app.ui.NativeSelectOption, {
					value: "",
					children: "Type new ones"
				}), ask.saved.map((item) => /* @__PURE__ */ (0, react_jsx_runtime.jsxs)(_fxbot_app.ui.NativeSelectOption, {
					value: item.id,
					children: [
						"Use ",
						item.name,
						item.last4 ? ` (ending ${item.last4})` : ""
					]
				}, item.id))]
			}),
			!use && /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("form", {
				className: "grid gap-2",
				onSubmit: (e) => {
					e.preventDefault();
					fill();
				},
				children: [
					ask.kind === "login" && /* @__PURE__ */ (0, react_jsx_runtime.jsx)(Field, {
						id: `${ask.id}-site`,
						label: "Site",
						value: site,
						onChange: setSite,
						placeholder: "https://example.com"
					}),
					kind.fields.map(([field, label, secret, multiline]) => /* @__PURE__ */ (0, react_jsx_runtime.jsx)(Field, {
						id: `${ask.id}-${field}`,
						label,
						secret,
						multiline,
						value: values[field] ?? "",
						onChange: (value) => setValues({
							...values,
							[field]: value
						})
					}, field)),
					ask.kind === "key" && /* @__PURE__ */ (0, react_jsx_runtime.jsx)(Field, {
						id: `${ask.id}-hosts`,
						label: "Hosts it's for, such as api.github.com",
						value: hosts,
						onChange: setHosts
					}),
					ask.kind !== "code" && /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("label", {
						className: "flex items-center gap-2",
						children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)(_fxbot_app.ui.Checkbox, {
							checked: save,
							onCheckedChange: (on) => setSave(on === true),
							"aria-label": "Save to the vault"
						}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", { children: "Save to the vault" })]
					}),
					ask.kind !== "code" && save && /* @__PURE__ */ (0, react_jsx_runtime.jsx)(Field, {
						id: `${ask.id}-as`,
						label: "Save as",
						value: as,
						onChange: setAs
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
						type: "submit",
						hidden: true
					})
				]
			}),
			error && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
				className: "text-destructive",
				children: error
			}),
			/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
				className: "flex flex-wrap gap-2",
				children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)(_fxbot_app.ui.Button, {
					type: "button",
					size: "sm",
					disabled: sent,
					onClick: fill,
					children: "Fill in"
				}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)(_fxbot_app.ui.Button, {
					type: "button",
					size: "sm",
					variant: "ghost",
					disabled: sent,
					onClick: () => send({ answer: "decline" }),
					children: "Decline"
				})]
			})
		]
	});
}
function Cards({ bot }) {
	return useAsks().filter((ask) => ask.bot === bot.id).map((ask) => /* @__PURE__ */ (0, react_jsx_runtime.jsx)(Form, {
		ask,
		name: bot.name
	}, ask.id));
}
function Waiting() {
	const open = useAsks();
	const bots = (0, _fxbot_app.useBots)() ?? [];
	if (!open.length) return null;
	return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("section", {
		className: "grid gap-2 text-sm",
		"aria-label": "Waiting",
		children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("h2", {
			className: "font-medium",
			children: "Waiting"
		}), open.map((ask) => /* @__PURE__ */ (0, react_jsx_runtime.jsx)(Form, {
			ask,
			name: bots.find((bot) => bot.id === ask.bot)?.name ?? "A bot"
		}, ask.id))]
	});
}
function about(item) {
	if (item.kind === "login") return [item.sites.map(hostOf).join(", "), item.plain.username].filter(Boolean).join(", ");
	if (item.kind === "card") return [item.plain.last4 && `ending ${item.plain.last4}`, item.plain.name].filter(Boolean).join(", ");
	if (item.kind === "key") return [item.plain.variable, item.sites.join(", ")].filter(Boolean).join(", ");
	return [item.plain.name, item.plain.email].filter(Boolean).join(", ");
}
function Editor({ item, onDone }) {
	const bots = (0, _fxbot_app.useBots)() ?? [];
	const [kind, setKind] = (0, react.useState)(item?.kind ?? "login");
	const [name, setName] = (0, react.useState)(item?.name ?? "");
	const [hint, setHint] = (0, react.useState)(item?.hint ?? "");
	const [sites, setSites] = (0, react.useState)((item?.sites ?? []).join("\n"));
	const [values, setValues] = (0, react.useState)(item ? { ...item.plain } : {});
	const [picked, setPicked] = (0, react.useState)(item?.bots ?? null);
	const [error, setError] = (0, react.useState)("");
	const [sent, setSent] = (0, react.useState)(false);
	const chosen = picked ?? bots.map((bot) => bot.id);
	const save = () => {
		setError("");
		setSent(true);
		const body = {
			kind,
			name,
			hint,
			values,
			sites: lines(sites),
			bots: chosen
		};
		(item ? call(`items/${item.id}`, "PUT", body) : call("items", "POST", body)).then(onDone, (e) => (setError(e.message), setSent(false)));
	};
	return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("form", {
		className: "grid gap-2 rounded-lg border p-3 text-sm",
		onSubmit: (e) => {
			e.preventDefault();
			save();
		},
		children: [
			!item && /* @__PURE__ */ (0, react_jsx_runtime.jsx)(_fxbot_app.ui.NativeSelect, {
				"aria-label": "Kind",
				className: "w-full",
				value: kind,
				onChange: (e) => (setKind(e.target.value), setValues({})),
				children: [
					"login",
					"card",
					"contact",
					"key"
				].map((one) => /* @__PURE__ */ (0, react_jsx_runtime.jsx)(_fxbot_app.ui.NativeSelectOption, {
					value: one,
					children: kinds[one].label
				}, one))
			}),
			/* @__PURE__ */ (0, react_jsx_runtime.jsx)(Field, {
				id: "vault-name",
				label: "Name",
				value: name,
				onChange: setName,
				placeholder: {
					login: "GitHub",
					card: "Visa",
					contact: "Home",
					key: "GitHub token"
				}[kind]
			}),
			kind === "login" && /* @__PURE__ */ (0, react_jsx_runtime.jsx)(Field, {
				id: "vault-sites",
				label: "Sites, one a line",
				multiline: true,
				value: sites,
				onChange: setSites,
				placeholder: "https://github.com"
			}),
			kinds[kind].fields.map(([field, label, secret, multiline]) => /* @__PURE__ */ (0, react_jsx_runtime.jsx)(Field, {
				id: `vault-${field}`,
				label,
				secret,
				multiline,
				value: values[field] ?? "",
				onChange: (value) => setValues({
					...values,
					[field]: value
				}),
				placeholder: secret && item?.set.includes(field) ? field === "number" && item.plain.last4 ? `Ending ${item.plain.last4}. Type to replace it.` : "Set. Type to replace it." : ""
			}, field)),
			kind === "key" && /* @__PURE__ */ (0, react_jsx_runtime.jsx)(Field, {
				id: "vault-hosts",
				label: "Hosts it's for, one a line",
				multiline: true,
				value: sites,
				onChange: setSites,
				placeholder: "api.github.com"
			}),
			/* @__PURE__ */ (0, react_jsx_runtime.jsx)(Field, {
				id: "vault-hint",
				label: "A hint bots read, if you like",
				value: hint,
				onChange: setHint,
				placeholder: "For work purchases"
			}),
			/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
				className: "grid gap-1",
				children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
					className: "text-xs text-muted-foreground",
					children: "Bots that may use it"
				}), bots.map((bot) => /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("label", {
					className: "flex items-center gap-2",
					children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)(_fxbot_app.ui.Checkbox, {
						checked: chosen.includes(bot.id),
						onCheckedChange: (on) => setPicked(on === true ? [...chosen, bot.id] : chosen.filter((id) => id !== bot.id)),
						"aria-label": bot.name
					}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", { children: bot.name })]
				}, bot.id))]
			}),
			error && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
				className: "text-destructive",
				children: error
			}),
			/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
				className: "flex flex-wrap gap-2",
				children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)(_fxbot_app.ui.Button, {
					type: "submit",
					size: "sm",
					disabled: sent,
					children: item ? "Save" : "Add"
				}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)(_fxbot_app.ui.Button, {
					type: "button",
					size: "sm",
					variant: "ghost",
					onClick: () => onDone(),
					children: "Cancel"
				})]
			})
		]
	});
}
function Items() {
	const bots = (0, _fxbot_app.useBots)() ?? [];
	const [items, setItems] = (0, react.useState)(null);
	const [editing, setEditing] = (0, react.useState)(null);
	const [removing, setRemoving] = (0, react.useState)(null);
	const [error, setError] = (0, react.useState)("");
	const load = () => call("items").then(setItems, (e) => setError(e.message));
	(0, react.useEffect)(() => void load(), []);
	if (!items) return error ? /* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
		className: "text-sm text-destructive",
		children: error
	}) : null;
	const done = () => (setEditing(null), void load());
	const whose = (item) => item.bots.length === bots.length && bots.length > 1 ? "every bot" : item.bots.map((id) => bots.find((bot) => bot.id === id)?.name).filter(Boolean).join(", ") || "no bot";
	return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("section", {
		className: "grid gap-2 text-sm",
		"aria-label": "Items",
		children: [
			/* @__PURE__ */ (0, react_jsx_runtime.jsx)("h2", {
				className: "font-medium",
				children: "Items"
			}),
			/* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
				className: "text-muted-foreground",
				children: "Bots use these by name. They read a login's username, a card's last four digits, contact details, and a key's variable, never a password, a card's number, or a key."
			}),
			items.length === 0 && editing !== "new" && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
				className: "text-muted-foreground",
				children: "Nothing yet. Add one here, or a bot asks with a form when it needs one."
			}),
			items.length > 0 && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
				className: "divide-y overflow-hidden rounded-xl border",
				children: items.map((item) => editing === item.id ? /* @__PURE__ */ (0, react_jsx_runtime.jsx)(Editor, {
					item,
					onDone: done
				}, item.id) : /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
					className: "flex items-center gap-3 px-3 py-2 text-sm transition-colors hover:bg-muted has-focus-visible:bg-muted",
					children: [/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", {
						className: "grid min-w-0 flex-1 gap-0.5",
						children: [/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", {
							className: "truncate",
							children: [
								item.name,
								" ",
								/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", {
									className: "text-muted-foreground",
									children: ["· ", kinds[item.kind].label]
								})
							]
						}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
							className: "truncate text-xs text-muted-foreground",
							children: [
								about(item),
								`for ${whose(item)}`,
								item.usedAt ? `last used ${new Date(item.usedAt).toLocaleDateString()}` : "not used yet"
							].filter(Boolean).join(" · ")
						})]
					}), removing === item.id ? /* @__PURE__ */ (0, react_jsx_runtime.jsxs)(react_jsx_runtime.Fragment, { children: [/* @__PURE__ */ (0, react_jsx_runtime.jsxs)(_fxbot_app.ui.Button, {
						type: "button",
						size: "xs",
						variant: "destructive",
						onClick: () => call(`items/${item.id}`, "DELETE").then(() => (setRemoving(null), void load()), (e) => setError(e.message)),
						children: ["Remove ", item.name]
					}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)(_fxbot_app.ui.Button, {
						type: "button",
						size: "xs",
						variant: "ghost",
						onClick: () => setRemoving(null),
						children: "Keep"
					})] }) : /* @__PURE__ */ (0, react_jsx_runtime.jsxs)(react_jsx_runtime.Fragment, { children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)(_fxbot_app.ui.Button, {
						type: "button",
						size: "xs",
						variant: "ghost",
						onClick: () => setEditing(item.id),
						children: "Edit"
					}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)(_fxbot_app.ui.Button, {
						type: "button",
						size: "xs",
						variant: "ghost",
						onClick: () => setRemoving(item.id),
						children: "Remove"
					})] })]
				}, item.id))
			}),
			editing === "new" ? /* @__PURE__ */ (0, react_jsx_runtime.jsx)(Editor, { onDone: done }) : /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
				className: "flex flex-wrap gap-2",
				children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)(_fxbot_app.ui.Button, {
					type: "button",
					size: "sm",
					variant: "outline",
					onClick: () => setEditing("new"),
					children: "Add an item"
				})
			}),
			error && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
				className: "text-destructive",
				children: error
			})
		]
	});
}
function Tab() {
	return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
		className: "grid gap-6",
		children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)(Waiting, {}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)(Items, {})]
	});
}
function Section({ bot }) {
	const [items, setItems] = (0, react.useState)(null);
	const [error, setError] = (0, react.useState)("");
	const load = () => call(`bots/${bot.id}`).then(setItems, (e) => setError(e.message));
	(0, react.useEffect)(() => void load(), [bot.id]);
	if (!items) return null;
	const flip = (item, on) => {
		setItems(items.map((one) => one.id === item.id ? {
			...one,
			on
		} : one));
		call(`bots/${bot.id}/items/${item.id}`, "PUT", { on }).then(load, (e) => (setError(e.message), void load()));
	};
	return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("section", {
		className: "grid gap-2 text-sm",
		"aria-label": "Vault",
		children: [
			/* @__PURE__ */ (0, react_jsx_runtime.jsx)("h2", {
				className: "font-medium",
				children: "Vault"
			}),
			items.length === 0 ? /* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
				className: "text-muted-foreground",
				children: "Nothing in the vault yet. Add items in Settings, under Vault."
			}) : /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
				className: "divide-y overflow-hidden rounded-xl border",
				children: items.map((item) => /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("label", {
					className: "flex items-center gap-3 px-3 py-2 text-sm transition-colors hover:bg-muted has-focus-visible:bg-muted",
					children: [/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", {
						className: "min-w-0 flex-1 truncate",
						children: [
							item.name,
							" ",
							/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", {
								className: "text-muted-foreground",
								children: ["· ", kinds[item.kind].label]
							})
						]
					}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)(_fxbot_app.ui.Switch, {
						"aria-label": item.name,
						checked: item.on,
						onCheckedChange: (on) => flip(item, on)
					})]
				}, item.id))
			}),
			error && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
				className: "text-destructive",
				children: error
			})
		]
	});
}
function setup(app) {
	app.chat(Cards);
	app.settings(Tab);
	app.botSettings(Section);
}
module.exports = setup;
