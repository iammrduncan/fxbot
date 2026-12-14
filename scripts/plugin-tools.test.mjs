import { test } from "node:test";
import assert from "node:assert/strict";
import { pluginTools } from "../packages/sdk/src/plugin-tools.ts";

function setup() {
  const pkg = { kind: "package", name: "example", from: "fxbot", ref: "sample/repo" };
  const server = { kind: "mcp", from: "fxbot", name: "org.example/server", url: "https://example.org/mcp" };
  const skill = { kind: "skill", from: "fxbot", id: "sample/repo/a", name: "a" };
  const registry = {
    searchPackages: () => ({ cards: [pkg] }),
    searchSkills: (_, vetted) => (assert.equal(vetted, true), { cards: [skill] }),
    search: (_, opts) => (assert.equal(opts.vetted, true), { cards: [server, { ...server, name: "other", from: "github" }] }),
  };
  const adds = [];
  const plugins = [{ kind: "mcp", name: "private", bots: "each", on: ["b"], url: "private-address", headers: ["secret"] }];
  const tools = pluginTools(registry, async () => plugins, async (ref, hash) => {
    assert.equal(hash, "reviewed");
    adds.push(ref);
    return { name: "added" };
  });
  const call = { context: { bot: "a" }, signal: new AbortController().signal };
  const propose = id => tools.install.execute({ id }, call);
  return { tools, propose, adds, call, pkg, server, plugins };
}

test("search is scoped and rejects unlisted sources even with unvetted browsing", async () => {
  const { tools, propose, call, server } = setup();
  const result = await tools.search.execute({}, call);
  assert.deepEqual(result.installed, []);
  assert.equal(result.catalog.length, 3);
  assert(!JSON.stringify(result).includes("private-address"));
  for (const id of ["package:sample/repo", "https://example.org", "mcp:other", "skill:unlisted"]) await propose(id);
  server.local = true;
  await propose("mcp:org.example/server");
  assert.deepEqual(tools.requests(), []);
});

test("requests are unique and owner approval binds the ref and hash once", async () => {
  const { tools, propose, adds } = setup();
  for (const name of ["package:example", "mcp:org.example/server", "skill:sample/repo/a"]) {
    await Promise.all([propose(name), propose(name)]);
    assert.equal(tools.requests().length, 1);
    const [{ id }] = tools.requests();
    await assert.rejects(tools.approve(id, ""));
    const results = await Promise.allSettled([tools.approve(id, "reviewed"), tools.approve(id, "reviewed")]);
    assert.equal(results.filter(r => r.status === "fulfilled").length, 1);
  }
  assert.deepEqual(adds, [{ repo: "sample/repo", from: "fxbot" }, { registry: "org.example/server", from: "fxbot" }, { skill: "sample/repo/a", from: "fxbot" }]);
});

test("dismissed, expired and changed requests cannot install", async () => {
  const { tools, propose, adds, pkg } = setup();
  for (const reason of ["dismissed", "expired", "changed"]) {
    await propose("package:example");
    const [request] = tools.requests();
    if (reason === "dismissed") tools.dismiss(request.id);
    if (reason === "expired") request.expires = 0;
    if (reason === "changed") pkg.ref = "changed/repo";
    await assert.rejects(tools.approve(request.id, "reviewed"));
  }
  assert.deepEqual(adds, []);
});
