import { test } from "node:test";
import { Lru } from "./lru.ts";

test("lru basic", (t) => {
  const lru = new Lru({ capacity: 3 });
  lru.set("a", 1);
  lru.set("b", 2);
  lru.set("c", 3);
  t.assert.deepEqual(lru.serialize(), [
    ["c", 3, 1],
    ["b", 2, 1],
    ["a", 1, 1],
  ]);
  lru.set("d", 4);
  t.assert.deepEqual(lru.serialize(), [
    ["d", 4, 1],
    ["c", 3, 1],
    ["b", 2, 1],
  ]);
  lru.set("c", 5);
  lru.get("b");
  lru.set("e", 6);
  t.assert.deepEqual(lru.serialize(), [
    ["e", 6, 1],
    ["b", 2, 1],
    ["c", 5, 1],
  ]);
  lru.capacity = 10;
  lru.set("a", 0);
  lru.set("z", 1);
  lru.set("x", 1);
  lru.set("w", 1);
  t.assert.deepEqual(lru.serialize(), [
    ["w", 1, 1],
    ["x", 1, 1],
    ["z", 1, 1],
    ["a", 0, 1],
    ["e", 6, 1],
    ["b", 2, 1],
    ["c", 5, 1],
  ]);
  lru.delete("a");
  t.assert.deepEqual(lru.serialize(), [
    ["w", 1, 1],
    ["x", 1, 1],
    ["z", 1, 1],
    ["e", 6, 1],
    ["b", 2, 1],
    ["c", 5, 1],
  ]);
  lru.capacity = 2;
  t.assert.deepEqual(lru.serialize(), [
    ["w", 1, 1],
    ["x", 1, 1],
  ]);
  lru.ensureUnusedCapacity(1);
  t.assert.deepEqual(lru.serialize(), [
    ["w", 1, 1],
  ]);
  lru.ensureUnusedCapacity(1.2);
  t.assert.deepEqual(lru.serialize(), []);
  lru.ensureUnusedCapacity(2);
});
test("lru sized elements", (t) => {
  const lru = new Lru<string, number>({ capacity: 10, sizeFn: (v) => v });
  lru.set("a", 3);
  lru.set("b", 3);
  lru.set("c", 3);
  t.assert.deepEqual(lru.serialize(), [
    ["c", 3, 3],
    ["b", 3, 3],
    ["a", 3, 3],
  ]);
  // hitting exact capacity
  lru.set("d", 1);
  lru.set("d", 1);
  t.assert.deepEqual(lru.serialize(), [
    ["d", 1, 1],
    ["c", 3, 3],
    ["b", 3, 3],
    ["a", 3, 3],
  ]);
  lru.set("e", 1);
  t.assert.deepEqual(lru.serialize(), [
    ["e", 1, 1],
    ["d", 1, 1],
    ["c", 3, 3],
    ["b", 3, 3],
  ]);
  lru.clear();
  lru.set("a", 3);
  lru.set("b", 3);
  lru.set("c", 3);
  lru.set("d", 1);
  lru.get("a");
  lru.get("b");
  lru.get("c");
  lru.set("e", 1);
  t.assert.deepEqual(lru.serialize(), [
    ["e", 1, 1],
    ["c", 3, 3],
    ["b", 3, 3],
    ["a", 3, 3],
  ]);
});
test("lru throw on exceeding capacity", (t) => {
  const lru = new Lru<string, number>({ capacity: 1, sizeFn: (v) => v });
  lru.set("e", 1);
  lru.set("e", 1);
  t.assert.throws(() => lru.set("e", 2), RangeError);
  t.assert.throws(() => lru.set("d", 2), RangeError);
  lru.set("d", 1);
});
test("locked items cannot be evicted", (t) => {
  const lru = new Lru<string, number>({ capacity: 3, sizeFn: (v) => v });
  lru.set("e", 1);
  lru.set("d", 1);
  lru.set("f", 1);

  const unlock = lru.lock("e");
  lru.ensureUnusedCapacity(2);
  t.assert.deepEqual(lru.serialize(), [
    ["e", 1, 1],
  ]);

  unlock();

  lru.ensureUnusedCapacity(3);

  t.assert.deepEqual(lru.serialize(), []);
});
test("throws on evicting a locked item", (t) => {
  const lru = new Lru<string, number>({ capacity: 3, sizeFn: (v) => v });
  lru.set("e", 1);
  void lru.lock("e");
  t.assert.throws(() => lru.ensureUnusedCapacity(3), RangeError);
});
