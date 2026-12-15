import { readFileSync } from "node:fs";

// An external SVG cannot inherit the page's CSS variables.
export function siteTheme() {
  return {
    name: "site-theme",
    transformIndexHtml: {
      order: "pre",
      handler(html, { path }) {
        if (path === "/index.html") return html;

        const theme = readFileSync("examples/shared/siteTheme.js", "utf8");
        const header = html.match(/<!-- site-header: (\w+) -->/);
        if (header) {
          const [slot, page] = header;
          const markup = readFileSync(
            "examples/shared/siteHeader.html",
            "utf8",
          ).replace(`>${page}</a>`, ` aria-current="page">${page}</a>`);
          html = html.replace(slot, markup);
        }

        const css = readFileSync("examples/theme.css", "utf8");
        const colors = css
          .split("}")[0]
          .match(/--viewer-(?:surface|accent-dark|accent-light):[^;]+;/g)
          .join("");
        const svg = readFileSync("examples/favicon.svg", "utf8").replace(
          "<defs>",
          `<defs><style>:root{${colors}}</style>`,
        );
        const url = `data:image/svg+xml,${encodeURIComponent(svg)}`;

        // Vite inlines this import so the links are in place before page CSS loads.
        const styles = header
          ? '@import "/examples/shared/siteHeader.css";'
          : "";
        return html
          .replace(/href="[^"]*favicon\.svg"/, `href="${url}"`)
          .replace(
            "</title>",
            `</title><style>${styles}:root{--viewer-logo:url("${url}")}</style><script>${theme}</script>`,
          );
      },
    },
  };
}
