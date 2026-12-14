import { readFileSync } from "node:fs";

// An external SVG cannot inherit the page's CSS variables.
export function themeIcon() {
  return {
    name: "theme-icon",
    transformIndexHtml: {
      order: "pre",
      handler(html) {
        const css = readFileSync("examples/theme.css", "utf8");
        const colors = css
          .match(/--viewer-(?:surface|accent):[^;]+;/g)
          .join("");
        const svg = readFileSync("examples/favicon.svg", "utf8").replace(
          "<defs>",
          `<defs><style>:root{${colors}}</style>`,
        );
        const url = `data:image/svg+xml,${encodeURIComponent(svg)}`;
        return html
          .replace(/href="[^"]*favicon\.svg"/, `href="${url}"`)
          .replace(
            "</head>",
            `<style>:root{--viewer-logo:url("${url}")}</style></head>`,
          );
      },
    },
  };
}
