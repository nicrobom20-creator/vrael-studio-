import assert from "node:assert/strict";
import { phraseHit } from "./phrase.ts";

assert.equal(phraseHit("Hello!", "Hello"), true);
assert.equal(phraseHit("a tee please", "A tea, please."), true);
assert.equal(phraseHit("hallo", "hello"), true);
assert.equal(phraseHit("thank yu", "thank you"), true);
assert.equal(phraseHit("ni hao", "你好"), true);
assert.equal(phraseHit("xiexie", "谢谢"), true);
assert.equal(phraseHit("wo xiang he kafei", "我想喝咖啡"), true);
assert.equal(phraseHit("goodbye", "hello"), false);
assert.equal(phraseHit("", "hello"), false);
console.log("phrase tests ok");
