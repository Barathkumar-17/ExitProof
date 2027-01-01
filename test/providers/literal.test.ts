import assert from "node:assert/strict";
import { test } from "node:test";
import { literal } from "../../src/router/literal";

test("a value written into code evaluates unchanged and carries no raw unsafe characters", () => {
  const value = { text: "</script> <!-- \u2028 \u2029 \n \t \0 \" \\ ` ${x}", route: "github:get:/repos/{owner}" };
  const code = literal(value);
  assert.doesNotMatch(code, /[<>\u2028\u2029\n\t\0]/);
  assert.deepEqual(new Function(`return ${code};`)(), value);
  assert.ok(code.includes('"github:get:/repos/{owner}"'), "paths are left as they are");
});
