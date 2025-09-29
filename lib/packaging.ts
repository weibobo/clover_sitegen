// Tools that `lib` uses to package itself for NPM.
// This depends on an installation of `ts-to-jsdoc` available as a resolvable node module.

export async function updateJsrPackageExportsToAll(
  absPath: string,
  p: progress.Ref,
) {
  using _ = p.start("update deno.json");
  const manifestPath = path.join(absPath, "deno.json");
  const deno = JSON.parse(
    await fs.readFile(manifestPath, "utf-8"),
  );
  const newExports: Record<string, string> = {};
  for (const subPath of await fs.readdir(absPath, { recursive: true })) {
    if (!subPath.match(/\.tsx?$/)) continue;
    if (subPath.match(/\.(test|sample)\.tsx?$/)) continue;
    if (subPath.startsWith("dist")) continue;
    newExports["./" + subPath] = "./" + subPath;
  }
  deno.exports = Object.fromEntries(
    Object.entries(newExports).sort(([a], [b]) => a.localeCompare(b)),
  ) as typeof deno.exports;
  await fs.writeFile(manifestPath, JSON.stringify(deno, null, 2));
}

interface TsToJsdoc {
  transpileFile: (opts: { code: string }) => string;
}

export async function transpileForNpm(
  absPath: string,
  p: progress.Ref,
  packageJson: Record<string, unknown>,
  tsToJsdoc?: TsToJsdoc,
) {
  try {
    // @ts-expect-error optional dependency
    tsToJsdoc ??= await import("ts-to-jsdoc") as TsToJsdoc;
  } catch {
    // @ts-expect-error unsupported import specifier
    tsToJsdoc ??= await import("npm:ts-to-jsdoc@2.4.0") as TsToJsdoc;
  }
  const { transpileFile } = tsToJsdoc;

  using node = p.start("transpile into jsdoc for npm");
  const manifestPath = path.join(absPath, "deno.json");
  const deno = JSON.parse(
    await fs.readFile(manifestPath, "utf-8"),
  );
  const distPath = path.join(absPath, "dist-npm");
  await fs.rm(distPath, { recursive: true, force: true });
  await fs.mkdir(distPath, { recursive: true });

  const files: string[] = [];
  const exports: Record<string, string> = {};
  for (const subPath of await fs.readdir(absPath, { recursive: true })) {
    if (!subPath.match(/\.tsx?$/)) continue;
    if (subPath.startsWith("dist")) continue;
    files.push(subPath);
  }
  node.estimate = Object.keys(exports).length;
  for (const subPath of files) {
    using _ = node.start(subPath);
    const targetSubPath = subPath.replace(/\.tsx?$/, ".js");
    if (!subPath.match(/\.(test|sample)\.tsx?$/)) {
      exports["./" + subPath] = "./" + targetSubPath;
    }

    let code = transpileFile({
      code: await fs.readFile(path.join(absPath, subPath), "utf-8"),
    });
    code = code.replace(
      / from "lib\/([^"]+)"/g,
      (_, src) => {
        return ' from "./' + path.relative(
          path.dirname(subPath),
          src.replace(/\.tsx?$/, ".js"),
        ) + '"';
      },
    );
    if (packageJson.homepage) {
      code =
        "// This file is transpiled from TypeScript from paper clover's sitegen\n" +
        "// " + packageJson.homepage + "/" + subPath + "\n" +
        code;
    }
    const out = path.join(distPath, targetSubPath);
    await fs.mkdir(path.dirname(out), { recursive: true });
    await fs.writeFile(out, code);
    node.value += 1;
  }
  await fs.cp(
    path.join(absPath, "readme.npm.md"),
    path.join(distPath, "readme.md"),
  ).catch((e) => {
    if (e.code !== "ENOENT") throw e;
  });
  await fs.cp(
    path.join(absPath, "readme.changes.md"),
    path.join(distPath, "readme.changes.md"),
  ).catch((e) => {
    if (e.code !== "ENOENT") throw e;
  });
  const { name, description, ...rest } = packageJson;
  await fs.writeFile(
    path.join(distPath, "package.json"),
    JSON.stringify({
      name,
      description,
      version: deno.version,
      type: "module",
      ...rest,
    }),
  );
}

if (import.meta.main) {
  updateJsrPackageExportsToAll(import.meta.dirname!, progress)
    .then(() =>
      transpileForNpm(import.meta.dirname!, progress, {
        name: "@paperclover/lib",
        description: "high quality typescript libraries",
        homepage:
          "https://git.paperclover.net/clo/sitegen/src/branch/master/lib",
      })
    );
}

import * as progress from "lib/log/progress.ts";
import * as path from "node:path";
import * as fs from "node:fs/promises";
