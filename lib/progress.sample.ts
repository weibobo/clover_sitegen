const r = new progress.Root();
const stream = progress.encodeStream(r);
(async () => {
  for await (const chunk of stream) {
    console.log({ data: new TextDecoder().decode(chunk) });
  }
  console.log("it is done");
})();
// const r = progress;

const root = r.start("progress node", { estimate: 30 });
for (let i = 0; i < 10; i += 1) {
  {
    const subNodes = Array.from(
      { length: 4 },
      (_) => root.start("subtask " + random()),
    );
    await delay();
    subNodes[0]!.end();
    const n = subNodes[1]!.start("meowing", { estimate: 7 });
    const m = subNodes[1]!.start("purring", { estimate: 7 });
    let w: progress.Node | null = null;
    let x: progress.Node | null = null;
    let y: progress.Node | null = null;
    let z: progress.Node | null = null;
    for (let i = 0; i < 14; i += 1) {
      if (Math.random() > 0.5 && n.value < n.estimate) {
        n.inc();
      } else {
        m.inc();
      }
      await short();
      if (i === 5) subNodes[3]!.end();
      if (i === 3) {
        x = subNodes[2]!.start("other task");
        y = x.start("deeply nested");
        z = y.start("job");
        z.log.info("with inline logs");
        z.log.warn("with inline logs");
      }
      if (i == 8) z?.end();
      if (i === 6) w = y!.start("magic");
      if (i == 12) y!.end();
      if (i === 10) subNodes[3]!.end();
    }
    await delay();
    n.inc();
    await delay();
    n.end();
    root.inc();
    subNodes.forEach((x) => x.end());
  }
  {
    const subNodes = Array.from(
      { length: 8 },
      (_) => root.start("subtask with count " + random()),
    );
    subNodes.forEach((x) => x.value = 1);
    await delay();
    subNodes[0]!.end();
    for (let i = 0; i < 80; i += 1) {
      const node = subNodes[Math.floor(Math.random() * 8)]!;
      node.inc();
      if (node.value > 10) node.end();
      await short();
    }
    await delay();
    subNodes.forEach((x) => x.end());
  }
}

async function delay() {
  await timers.setTimeout(Math.random() * 100 + 200);
}
async function short() {
  await timers.setTimeout(Math.random() * 50 + 50);
}
function random() {
  return Math.floor(Math.random() * 9999999).toString(32);
}

import * as progress from "lib/progress.ts";
import * as timers from "node:timers/promises";
