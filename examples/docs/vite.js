import { readFileSync } from "node:fs";
import path from "node:path";
import { normalizePath } from "vite";
import { renderComponentMap } from "./componentMap.js";
import { renderMarkdown } from "./markdown.js";

const template = "examples/docs/index.html";

function catalog() {
  const readme = readFileSync("README.md", "utf8");
  const [intro, docs] = readme.split("## Documentation\n");
  const start = intro.slice(intro.indexOf("## Installation"));
  const pages = [
    {
      group: "Getting started",
      title: "Quick start",
      id: "index",
      source: `# Quick start\n\n${start.replace("## Quick start\n", "").replaceAll("### ", "## ")}`,
    },
    {
      group: "Getting started",
      title: "Component map",
      id: "ComponentMap",
      keywords: "diagram connections mind map",
      render: renderComponentMap,
    },
  ];

  let group;
  for (const line of docs.split("## Development")[0].split("\n")) {
    if (line.startsWith("**")) group = line.slice(2, -2);
    const match = line.match(/^- \[(.+?)\]\(docs\/(\w+)\.md\)/);
    if (!match) continue;

    const [, title, id] = match;
    const source = readFileSync(`docs/${id}.md`, "utf8").replace(
      "[Back to documentation](../README.md#documentation)",
      "",
    );
    pages.push({ group, title, id, source });
  }

  for (const page of pages) {
    if (page.render) continue;
    // Include section titles and API names from the first column of tables.
    const terms = page.source.matchAll(/^(?:#{1,3} (.+)|\| `([^`]+)`)/gm);
    page.keywords = [page.id, ...Array.from(terms, (m) => m[1] ?? m[2])]
      .join(" ")
      .toLowerCase()
      .replace(/[^a-z0-9_ -]/g, "");
  }

  return pages;
}

function renderPage(pages, id) {
  const page = pages.find((item) => item.id === id);
  const { article, outline } = page.render
    ? page.render(pages)
    : renderMarkdown(page.source);
  const navigation = Object.entries(
    Object.groupBy(pages, (item) => item.group),
  ).map(([group, items]) => {
    const links = items.map((item) => {
      const href = item.id === "index" ? "./" : `./${item.id}.html`;
      const current = item === page ? ' aria-current="page"' : "";
      return `<a href="${href}" data-keywords="${item.keywords}"${current}>${item.title}</a>`;
    });
    return `<section><h2>${group}</h2>${links.join("")}</section>`;
  });

  const slots = {
    title: page.title,
    pages: navigation.join(""),
    article,
    outline,
  };
  return readFileSync(template, "utf8").replace(
    /{{(\w+)}}/g,
    (_, key) => slots[key],
  );
}

export function docsPages() {
  const pages = catalog();
  const inputs = pages.map(({ id }) => `docs/${id}.html`);
  const files = new Map(
    inputs.map((input) => [
      normalizePath(path.resolve(input)),
      path.basename(input, ".html"),
    ]),
  );

  return {
    name: "gsl-docs",
    config() {
      return { build: { rolldownOptions: { input: inputs } } };
    },
    resolveId(id) {
      if (inputs.includes(id)) return normalizePath(path.resolve(id));
    },
    load(id) {
      if (files.has(id)) return renderPage(pages, files.get(id));
    },
    configureServer(server) {
      server.middlewares.use(async (req, res, next) => {
        const base = server.config.base;
        const url = req.url.split("?")[0];
        if (!url.startsWith(`${base}docs/`)) return next();
        const input =
          url === `${base}docs/` ? "docs/index.html" : url.slice(base.length);
        const id = input.match(/^docs\/(\w+)\.html$/)?.[1];
        if (!id) return next();

        const current = catalog();
        if (!current.some((page) => page.id === id)) return next();
        const html = renderPage(current, id);
        res.setHeader("Content-Type", "text/html");
        res.end(await server.transformIndexHtml(url, html));
      });
    },
  };
}
