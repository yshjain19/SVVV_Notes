const { test } = require("node:test");
const assert = require("node:assert/strict");
const ejs = require("ejs");
const path = require("node:path");

const request = {
  _id: "r1", title: "Trees", subject: "DSA", course: "B.Tech CSE",
  semester: "V", createdAt: new Date(), requestedBy: { username: "student" },
};
const render = (view, locals) => ejs.renderFile(
  path.join(__dirname, "../views/requests", view + ".ejs"),
  { layout() {}, currentUser: null, relatedNotes: [], q: "", course: "", semester: "",
    status: "all", totalOpenCount: 1, totalFulfilledCount: 0, requests: [], ...locals },
);

test("status links keep encoded filters, reset the page and allow clearing", async () => {
  const q = "Trees & graphs";
  const html = await render("index", { ...request, q, status: "Open", currentPage: 2, totalPages: 3 });
  const links = [...html.matchAll(/href="(\/requests\?[^"]+)"/g)]
    .map(([, href]) => new URL(href.replaceAll("&amp;", "&"), "https://example.org").searchParams);
  for (const status of ["Open", "Fulfilled"]) {
    const badge = links.find(p => p.get("status") === status && !p.has("page"));
    assert.deepEqual(Object.fromEntries(badge), { status, q, course: request.course, semester: "V" });
  }
  assert.ok(links.some(p => p.get("page") === "3" && p.get("q") === q && p.get("status") === "Open"));
  assert.match(html, /href="\/requests"[^>]*>Clear filters/);
});

for (const [status, linked] of [["Open", false], ["Fulfilled", false], ["Fulfilled", true]]) {
  test("request actions for " + status + (linked ? " with PDF" : " without PDF"), async () => {
    const item = { ...request, status, fulfilledWith: linked ? { _id: "pdf1", title: "Answer" } : null };
    const detail = await render("show", { request: item });
    const list = await render("index", { requests: [item] });
    assert.doesNotMatch(detail, /Community Broadcast Active|emailed to all/);
    for (const html of [detail, list]) {
      assert.equal(html.includes("/notes/new?"), status === "Open");
      assert.equal(html.includes("/notes/pdf1"), linked);
      if (!linked && status === "Fulfilled") assert.match(html, /Resolved without a linked note/);
    }
  });
}

test("the two post options explicitly select or skip classmate mail", async () => {
  const html = await render("new", {});
  for (const value of ["yes", "no"]) {
    assert.ok(html.includes('name="request[notifyClassmates]" value="' + value + '"'));
  }
  assert.doesNotMatch(html, /automatically delivered/);
});
