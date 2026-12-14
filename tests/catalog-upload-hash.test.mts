import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash, randomBytes } from "node:crypto";
import { sha256 } from "../packages/validation/src/sha256.ts";
test("upload SHA-256 matches standard vectors and Node for padding boundaries and large files", () => {
  for (const size of [0, 1, 3, 55, 56, 63, 64, 65, 127, 128, 1024, 1000000]) {
    const input = randomBytes(size);
    assert.equal(
      sha256(input),
      createHash("sha256").update(input).digest("hex"),
    );
  }
  assert.equal(
    sha256(new TextEncoder().encode("abc")),
    "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad",
  );
});
