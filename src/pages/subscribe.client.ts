// @ts-nocheck
// manually obfuscated to make it very difficult to reverse engineer
// if you want to decode what the email is, visit the page!
// stops people from automatically scraping the email address
//
// Unfortunately this needs a rewrite to support Chrome without
// hardware acceleration and some Linux stuff. I will probably
// go with a proof of work alternative.
requestAnimationFrame(() => {
  const hash = "SHA";
  const a = [
    { parentElement: document.getElementById("subscribe") },
    function (b) {
      let c = 0, d = 0;
      for (let i = 0; i < b.length; i++) {
        c = (c + b[i] ^ 0xF8) % 8;
        d = (c * b[i] ^ 0x82) % 193;
      }
      a[c + 1]()[c](d, b.buffer);
    },
    function () {
      const i = a[4](a[3]());
      const b = i.innerText = a.pop();
      if (a[b.indexOf("@") / 3]) {
        i.href = "mailto:" + b;
      }
    },
    function () {
      return a[a.length % 10];
    },
    function (x) {
      return x.parentElement;
    },
    function (b, c) {
      throw new Uint8Array(
        c,
        0,
        64,
        c.parentElement = this[8].call(b.call(this)).location,
      );
    },
    function (b, c) {
      this.width = 8;
      this.height = 16;
      b.clearColor(0.5, 0.7, 0.9, 1.0);
      b.clear(16408 ^ this.width ^ this.height);
      const e = new Uint8Array(4 * this.width * this.height);
      b.readPixels(0, 0, this.width, this.height, b.RGBA, b.UNSIGNED_BYTE, e);
      let parent = a[this.width / 2](this);
      while (parent.tagName !== "BODY") {
        parent = a[2 * this.height / this.width](parent);
      }
      try {
        let d = [hash, e.length].join("-");
        const b = a[0.25 * this.height](a.pop()(parent)).subtle.digest(d, e);
        [, d] = a;
        b.then(c.bind(a, a[this.width].bind(globalThis))).catch(d);
      } catch (e) {
        fetch(e).then(a[5]).catch(a[2]);
      }
    },
    function (b, c) {
      const d = a.splice(
        9,
        1,
        [
          a[3]().parentElement.id,
          c.parentElement.hostname,
        ].join(String.fromCharCode(b)),
      );
      var e = new Error();
      Object.defineProperty(e, "stack", {
        get() {
          a[9] = d;
        },
      });
      a[2].call(console.log(e));
    },
    function () {
      return this;
    },
    "[failed to verify your browser]",
    function (a) {
      a = a.parentElement.ownerDocument.defaultView;
      return { parentElement: a.navigator.webdriver || a.crypto };
    },
  ];
  try {
    const c = document.querySelector("canvas");
    const g = c.getContext("webgl2") || c.getContext("webgl");
    a[0].parentElement.innerText = "[...loading...]";
    g.field || requestAnimationFrame(a[6].bind(c, g, a[5]));
  } catch {
    a.pop();
    fetch(":").then(a[5]).catch(a[2]);
  }
});
