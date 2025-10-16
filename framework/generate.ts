// This file contains the main site generator build process.
// By using `incr.work`'s ability to cache work between runs,
// the site generator is very fast to re-run.
//
// See `watch.ts` for a live development environment.
const { toRel, toAbs } = incr;
const globalCssPath = toAbs("src/global.css");

export async function main() {
  if (!process.argv.includes("-f")) await incr.restore();
  await incr.compile(generate);
}

export async function generate(p: progress.Ref) {
  // -- read config and discover files --
  const siteConfig = await incr.work(p, readManifest);
  const metaTemplate: meta.Template = {
    ...siteConfig.meta,
    base: new URL(siteConfig.meta.base),
  };
  // -- start font work --
  const {
    staticFiles,
    scripts,
    views,
    pages,
  } = await discoverAllFiles(p, siteConfig);

  const aliasingInputs = Array.from(
    Map.groupBy([...staticFiles, ...pages], (x) => x.id),
  ).filter((x) => x[1].length > 1);
  if (
    aliasingInputs.length > 0
  ) {
    throw new Error(
      `source files alias:\n` +
        aliasingInputs.map(([id, files]) =>
          ` - ${id}\n` + files.map((x) => "   - " + x.file).join("\n")
        ).join("\n"),
    );
  }

  const builtFonts = fonts.buildFonts(p, siteConfig.fonts);

  // TODO: loadMarkoCache

  const pageNode = p.start("generate static pages", {});
  const viewNode = p.start("compile dynamic views", {});
  const staticNode = p.start("compress static asset", {});

  // -- perform build-time rendering --
  const builtPages = pages.map((item) =>
    incr.work(
      pageNode.start(item.file, { passive: true }),
      preparePage,
      { item, metaTemplate },
    )
  );
  const builtViews = views.map((item) =>
    incr.work(
      viewNode.start(item.file, { passive: true }),
      prepareView,
      item,
    )
  );
  Promise.allSettled(builtViews).then(() => viewNode.end());
  const builtStaticFiles = Promise.all(
    staticFiles.map((item) =>
      incr.work(staticNode, async (io, { id, file }) => {
        using _ = io.start(file);
        return void (await io.writeAsset({
          pathname: id,
          buffer: await io.readFile(file),
        }));
      }, item)
    ),
  ).then(() => staticNode.end());
  const routes = await Promise.all([...builtViews, ...builtPages]);

  const viewsAndDynPages: incr.Ref<PageOrView>[] = [
    ...builtViews,
    ...builtPages.filter((page) => UNWRAP(page.value).regenerate),
  ];

  // -- page resources --
  const scriptMap = incr.work(p, bundle.bundleClientJavaScript, {
    clientRefs: routes.flatMap((x) => x.clientRefs),
    extraPublicScripts: scripts.map((entry) => entry.file),
    dev: false,
  });
  const styleMap = prepareInlineCss(p, routes);

  // -- backend --
  const builtBackend = bundle.bundleServerJavaScript({
    progress: p,
    entries: siteConfig.backends,
    platform: "node",
    styleMap,
    scriptMap,
    viewItems: viewsAndDynPages.map((ref) => {
      const { id, file, type } = UNWRAP(ref.value);
      return { id: type === "page" ? `page:${id}` : id, file };
    }),
    viewRefs: viewsAndDynPages,
    metaTemplate,
  });

  // -- assemble page assets --
  const pAssemblePages = Promise.all(
    builtPages.map((page) => assembleAndWritePage(page, styleMap, scriptMap)),
  ).then(() => pageNode.end());

  await Promise.all([
    builtBackend,
    builtStaticFiles,
    pAssemblePages,
    builtFonts,
  ]);
}

export async function readManifest(io: Io) {
  using _ = io.start("read site manifest");
  const cfg = await io.import<typeof import("../src/site.ts")>("src/site.ts");
  return {
    siteSections: cfg.siteSections.map((section) => ({
      root: toRel(section.root),
      base: section.base ?? "/",
    })),
    backends: cfg.backends.map(toRel),
    fonts: cfg.fonts,
    meta: {
      ...cfg.meta,
      base: cfg.meta.base.toString(),
    },
  };
}

export async function discoverAllFiles(
  p: progress.Ref,
  siteConfig: Awaited<ReturnType<typeof readManifest>>,
) {
  using node = p.start("discover files");
  return (
    await Promise.all(
      siteConfig.siteSections.map(({ root: root, base }) =>
        incr.work(node, scanSiteSection, {
          root: toAbs(root),
          base: base.endsWith("/") ? base : base + "/",
        })
      ),
    )
  ).reduce((acc, next) => ({
    staticFiles: acc.staticFiles.concat(next.staticFiles),
    pages: acc.pages.concat(next.pages),
    views: acc.views.concat(next.views),
    scripts: acc.scripts.concat(next.scripts),
  }));
}

export async function scanSiteSection(io: Io, section: sg.Section) {
  using _ = io.start(toRel(section.root));
  // Static files are compressed and served as-is.
  // - "{section}/static/*.png"
  let staticFiles: FileItem[] = [];
  // Pages are rendered then served as static files.
  // - "{section}/pages/*.marko"
  let pages: FileItem[] = [];
  // Views are dynamically rendered pages called via backend code.
  // - "{section}/views/*.tsx"
  let views: FileItem[] = [];
  // Public scripts are bundled for the client as static assets under "/js/[...]"
  // This is used for the file viewer's canvases.
  // Note that '.client.ts' can be placed anywhere in the file structure.
  // - "{section}/scripts/*.client.ts"
  let scripts: FileItem[] = [];

  const sectionPath = (...sub: string[]) => path.join(section.root, ...sub);
  const rootPrefix = hot.projectSrc === section.root
    ? ""
    : path.relative(hot.projectSrc, section.root) + "/";
  const kinds = [
    {
      dir: sectionPath("pages"),
      list: pages,
      prefix: section.base,
      include: [".tsx", ".mdx", ".marko"],
      exclude: [".client.ts", ".client.tsx"],
      page: true,
    },
    {
      dir: sectionPath("static"),
      list: staticFiles,
      prefix: section.base,
      ext: true,
      page: true,
    },
    {
      dir: sectionPath("scripts"),
      list: scripts,
      prefix: rootPrefix,
      include: [".client.ts", ".client.tsx"],
      page: false,
    },
    {
      dir: sectionPath("views"),
      list: views,
      prefix: rootPrefix,
      include: [".tsx", ".mdx", ".marko"],
      exclude: [".client.ts", ".client.tsx"],
      page: false,
    },
  ];
  for (const kind of kinds) {
    const {
      dir,
      list,
      prefix,
      include = [""],
      exclude = [],
      ext = false,
    } = kind;

    let items;
    try {
      items = await io.readDirRecursive(dir);
    } catch (err: any) {
      if (err.code === "ENOENT") continue;
      throw err;
    }
    for (const subPath of items) {
      const file = path.join(dir, subPath);
      const stat = fs.statSync(file);
      if (stat.isDirectory()) continue;
      if (!include.some((e) => subPath.endsWith(e))) continue;
      if (exclude.some((e) => subPath.endsWith(e))) continue;
      const trim = ext
        ? subPath
        : subPath.slice(0, -path.extname(subPath).length).replaceAll(".", "/");
      let id = prefix + trim.replaceAll("\\", "/");
      if (kind.page && id.endsWith("/index")) {
        id = id.slice(0, -"/index".length) || "/";
      }
      list.push({ id, file: path.relative(hot.projectRoot, file) });
    }
  }

  return { staticFiles, pages, views, scripts };
}

export async function preparePage(
  io: Io,
  { item, metaTemplate }: { item: sg.FileItem; metaTemplate: meta.Template },
) {
  // -- load and validate module --
  let {
    default: Page,
    meta: metadata,
    theme: pageTheme,
    layout,
    regenerate,
  } = await io.import<sg.PageExports>(item.file);
  if (!Page) throw new Error("Page is missing a 'default' export.");
  if (!metadata) throw new Error("Page is missing 'meta' export with a title.");

  // -- css --
  if (layout?.theme) pageTheme = layout.theme;
  const theme: css.Theme = {
    ...css.defaultTheme,
    ...pageTheme,
  };
  const cssImports = Array.from(
    new Set([globalCssPath, ...hot.getCssImports(item.file)]),
    (file) => path.relative(hot.projectSrc, file),
  );

  // -- metadata --
  const renderedMetaPromise = Promise.resolve(
    typeof metadata === "function" ? metadata({ ssr: true }) : metadata,
  ).then((m) =>
    meta.render({
      canonical: item.id,
      ...m,
    }, metaTemplate)
  );

  // -- html --
  let page = render.element(Page);
  if (layout?.default) {
    page = render.element(layout.default, { children: page });
  }

  const sitegen = sg.context.init();
  const bodyPromise = render.async(page, [sitegen]);

  const [{ text }, renderedMeta] = await Promise.all([
    bodyPromise,
    renderedMetaPromise,
  ]);
  if (!renderedMeta.includes("<title>")) {
    throw new Error(
      "Page is missing 'meta.title'. " + "All pages need a title tag.",
    );
  }

  const styleKey = css.styleKey(cssImports, theme);
  return {
    type: "page",
    id: item.id,
    file: item.file,
    regenerate,
    html: text,
    meta: renderedMeta,
    cssImports,
    theme: theme ?? null,
    styleKey,
    clientRefs: Array.from(sitegen.scripts),
  } as const;
}

export async function prepareView(io: Io, item: sg.FileItem) {
  const module = await io.import<any>(item.file);
  if (!module.meta) throw new Error(`View is missing 'export const meta'`);
  if (!module.default) throw new Error(`View is missing a default export.`);
  const pageTheme = module.layout?.theme ?? module.theme;
  const theme: css.Theme = { ...css.defaultTheme, ...pageTheme };
  const cssImports = Array.from(
    new Set([globalCssPath, ...hot.getCssImports(item.file)]),
    (file) => path.relative(hot.projectSrc, file),
  );
  const styleKey = css.styleKey(cssImports, theme);
  return {
    type: "view",
    id: item.id,
    file: item.file,
    cssImports,
    theme,
    clientRefs: hot.getClientScriptRefs(item.file),
    hasLayout: !!module.layout?.default,
    styleKey,
  } as const;
}
export type PreparedView = Awaited<ReturnType<typeof prepareView>>;

export function prepareInlineCss(
  p: progress.Ref,
  items: Array<{ styleKey: string; cssImports: string[]; theme: css.Theme }>,
) {
  const node = p.start("bundle css");
  const map = new Map<string, incr.Ref<string>>();
  for (const { styleKey, cssImports, theme } of items) {
    if (map.has(styleKey)) continue;
    map.set(
      styleKey,
      incr.work(node, css.bundleCssFiles, { cssImports, theme, dev: false }),
    );
  }
  Promise.allSettled([...map.values()]).then(() => node.end());
  return map;
}

export type PreparedPage = Awaited<ReturnType<typeof preparePage>>;
export async function assembleAndWritePage(
  pageWork: incr.Ref<PreparedPage>,
  styleMap: Map<string, incr.Ref<string>>,
  scriptWork: incr.Ref<Record<string, string>>,
) {
  const page = await pageWork;
  ASSERT("passive" in pageWork.progress);
  const pageNode = pageWork.progress;
  return incr.work(
    pageWork.progress,
    async (io, { id, html, meta, styleKey, clientRefs, regenerate }) => {
      const inlineCss = await io.readWork(UNWRAP(styleMap.get(styleKey)));

      const scriptIds = clientRefs.map(hot.getScriptId);
      const scriptMap = await io.readWork(scriptWork);

      pageNode.passive = false;

      const scripts = sg.joinScripts(scriptIds
        .map((ref) => UNWRAP(scriptMap[ref], `Missing script ${ref}`)));

      const buffer = sg.wrapDocument({
        body: html,
        head: meta,
        inlineCss,
        scripts,
      });
      await io.writeAsset({
        pathname: id,
        buffer,
        headers: {
          "Content-Type": "text/html;charset=utf8",
        },
        regenerative: !!regenerate,
      });
      pageNode.passive = true;
    },
    page,
  );
}

export type PageOrView = PreparedPage | PreparedView;

import * as path from "node:path";

import * as fs from "#sitegen/fs";
import * as meta from "lib/render/meta.ts";
import * as render from "lib/render.ts";
import * as sg from "#sitegen";
import type { FileItem } from "#sitegen";
import * as progress from "../lib/progress.ts";

import * as bundle from "./bundle.ts";
import * as css from "./css.ts";
import * as fonts from "./font.ts";
import * as hot from "./hot.ts";
import * as incr from "./incremental.ts";
import { Io } from "./incremental.ts";
import { ASSERT, UNWRAP } from "lib/assert.ts";
