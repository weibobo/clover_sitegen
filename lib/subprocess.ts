// This file is expecting a full rewrite to abstract the Node API away
// entirely, exposing web streams I/O.

const execFileRaw: typeof child_process.execFile.__promisify__ = util.promisify(
  child_process.execFile,
);
/*** @deprecated */
export const exec: typeof execFileRaw = ((
  ...args: Parameters<typeof execFileRaw>
) =>
  execFileRaw(...args).catch((e: any) => {
    if (e?.message?.startsWith?.("Command failed")) {
      if (e.code > 2 ** 31) e.code |= 0;
      const code = e.signal ? `signal ${e.signal}` : `code ${e.code}`;
      e.message = `${e.cmd.split(" ")[0]} failed with ${code}`;
    }
    throw e;
  })) as any;

// const activePids = new Set<number>();

/*** @deprecated */
export interface SpawnOptions extends child_process.SpawnOptions {
  cmd: string[];
}
/*** @deprecated */
export function spawn(
  { cmd, ...rest }: SpawnOptions,
): child_process.ChildProcess {
  // rest.detached ??= true;
  const process = child_process.spawn(cmd[0]!, cmd.slice(1), rest);
  // const pid = rest.detached && process.pid ? -process.pid : process.pid;
  // if (pid) {
  //   activePids.add(pid);
  //   process.on("exit", () => void activePids.delete(pid));
  // }
  return process;
}

/*** @deprecated */
export interface ForkOptions extends child_process.ForkOptions {
  cmd: string[];
}

/*** @deprecated */
export function fork(
  { cmd, ...rest }: ForkOptions,
): child_process.ChildProcess {
  // rest.detached ??= true;
  const process = child_process.fork(cmd[0]!, cmd.slice(1), rest);
  // const pid = rest.detached && process.pid ? -process.pid : process.pid;
  // if (pid) {
  //     activePids.add(pid);
  //     process.on("exit", () => void activePids.delete(pid));
  // }
  return process;
}

/*** @deprecated */
export async function spawnAndWait(
  opts: SpawnOptions,
): Promise<{ stdout: Buffer | null; stderr: Buffer | null }> {
  opts.stdio ??= ["ignore", "inherit", "inherit"];
  const process = spawn(opts);
  const output = Promise.all([
    process.stdout ? Array.fromAsync(process.stdout).then(Buffer.concat) : null,
    process.stderr ? Array.fromAsync(process.stderr).then(Buffer.concat) : null,
  ]);
  let [code, signal] = (await events.EventEmitter.once(process, "exit")) as [
    number | null,
    string | null,
  ];
  if (code !== 0) {
    if (code !== null && code > 2 ** 31) code |= 0;
    const exit = signal ? `signal ${signal}` : `code ${code}`;
    throw new Error(`${opts.cmd[0]} failed with ${exit}`);
  }
  const [stdout, stderr] = await output;
  return { stdout, stderr };
}

// process.on("exit", () => {
//   for (const pid of activePids) {
//     console.info(`Kill ${Math.abs(pid)}`);
//     process.kill(pid, 9);
//   }
// });

// import * as process from "node:process";
import * as events from "node:events";
import * as util from "node:util";
import * as child_process from "node:child_process";
import { Buffer } from "node:buffer";
