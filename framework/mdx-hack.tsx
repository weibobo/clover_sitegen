export function useMDXComponents() {
  return {
    pre: async (
      { filename, whitespace, tint, children: [, , { className, children }] },
    ) => {
      const lang = className.split("-")?.[1] ?? null;
      const code = ["tsx", "jsx", "json", "html", "ts", "js"].includes(lang)
        ? await highlight.highlightCode(
          children.trim(),
          lang,
        )
        : children.trim();
      return (
        <figure class={["code", tint]}>
          {filename && <figcaption>{filename}</figcaption>}
          <pre
            style={whitespace ? { "white-space": whitespace } : {}}
          ><code>{render.raw(code)}</code></pre>
        </figure>
      );
    },
    code: ({ children }) => {
      return (
        <code>
          {children}
        </code>
      );
    },
  };
}
import * as highlight from "../src/file-viewer/highlight.ts";
import * as render from "lib/render.ts";
