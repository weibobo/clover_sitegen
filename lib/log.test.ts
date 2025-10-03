import { ASSERT, UNWRAP } from "lib/assert.ts";
import { test } from "node:test";
import * as headless from "lib/log/headless.ts";
import * as log from "lib/log.ts";

log satisfies log.Scope; // the namespace import is a valid Scope

test("writeLine buffers", () => {
  using host = new TestWidgetHost();
  host.writeLine("hello world");
  host.writeLine("and so on");
  host.expectFrame(0, {
    stdout: "hello world\nand so on\n",
  });
  host.writeLine("more logs");
  host.expectFrame(0, {
    stdout: "more logs\n",
  });
});

test("widget with interweaving logs", () => {
  const host = new TestWidgetHost();

  const _ = host.startWidget({
    format: (now) => `line one ${now}\nline two`,
  });

  host.expectFrame(0, {
    stderr: sync([
      ansi.startOfLine,
      "line one 0\nline two\n",
    ]),
  });

  host.writeLine("info: line of log");
  host.expectFrame(0, {
    out: sync([
      ansi.startOfLine,
      ansi.cursorUp(2),
      ansi.clearFullLine,
      "info: line of log\n",
      "line one 0\nline two\n",
    ]),
  });

  host.writeLine("warn: line of log");
  host.writeLine("error: line of log");
  host.expectFrame(0, {
    out: sync([
      ansi.startOfLine,
      ansi.cursorUp(1),
      ansi.clearFullLine,
      ansi.cursorUp(1),
      ansi.clearFullLine,
      "warn: line of log\n",
      "error: line of log\n",
      "line one 0\nline two\n",
    ]),
  });
});

function sync(text: string[]) {
  return ansi.syncStart + text.join("") + ansi.syncEnd;
}

class TestWidgetHost implements headless.WidgetHost {
  columns = 80;
  rows = 33;

  now = 0;

  stdout: string = "";
  stderr: string = "";
  out: string = "";
  writeCalls = 0;

  waitDuration = 0;
  waiter: (() => void) | null = null;

  writeLine: headless.WidgetHost["writeLine"];
  getDrawLock: headless.WidgetHost["getDrawLock"];
  startWidget: headless.WidgetHost["startWidget"];
  cancel: headless.WidgetHost["cancel"];

  constructor() {
    const host = headless.widgetHost({
      writeInteractive: (text) => {
        this.stderr += text;
        this.out += text;
        this.writeCalls += 1;
      },
      writeOutput: (text) => {
        this.stdout += text;
        this.out += text;
        this.writeCalls += 1;
      },
      now: () => {
        return this.now;
      },
      wait: (ms, cb) => {
        this.waitDuration = ms;
        this.waiter = cb;
        return () => this.waiter = null;
      },
      getSize: () => {
        return this;
      },
    });
    this.writeLine = host.writeLine;
    this.getDrawLock = host.getDrawLock;
    this.startWidget = host.startWidget;
    this.cancel = host.cancel;
  }

  expectFrame(ms: number, { stdout, stderr, out }: {
    stdout?: string;
    stderr?: string;
    out?: string;
  }) {
    const { waitDuration } = this;
    ASSERT(
      ms === waitDuration,
      `expected ${ms}ms to pass, only ${waitDuration}`,
    );

    const callback = UNWRAP(this.waiter, "no pending frame");
    this.waiter = null;
    this.now += this.waitDuration;
    callback();

    ASSERT(
      out == null || this.out === out,
      () =>
        `interweved out does not match\n` +
        `expected: ${ansi.debugAnsi(out ?? "")}\n` +
        `actual:   ${ansi.debugAnsi(this.out)}\n`,
    );
    ASSERT(
      stdout == null || this.stdout === stdout,
      () =>
        `standard out does not match\n` +
        `expected: ${ansi.debugAnsi(stdout ?? "")}\n` +
        `actual:   ${ansi.debugAnsi(this.stdout)}\n`,
    );
    ASSERT(
      stderr == null || this.stderr === stderr,
      () =>
        `interactive out does not match\n` +
        `expected: ${ansi.debugAnsi(stderr ?? "")}\n` +
        `actual:   ${ansi.debugAnsi(this.stderr)}\n`,
    );
    this.stdout = "";
    this.stderr = "";
    this.out = "";
  }

  [Symbol.dispose]() {
    ASSERT(!this.waiter, "there is a pending write!");
    ASSERT(!this.stdout, "unread standard out" + this.stdout);
    ASSERT(!this.stderr, "unread interactive out" + this.stderr);
  }
}

import * as ansi from "lib/string/ansi.ts";
