import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import test from "node:test";
import {JSDOM} from "jsdom";

test("language selection is injected into settings created after page startup", async t=>{
  const dom=new JSDOM("<!doctype html><html><body><main></main></body></html>",{
    runScripts:"outside-only",
    url:"https://example.org/"
  });
  const {window}=dom;
  t.after(()=>window.close());
  window.eval(await readFile("assets/response/i18n.js","utf8"));
  window.document.dispatchEvent(new window.Event("DOMContentLoaded"));

  const settings=window.document.createElement("div");
  settings.className="settings-top";
  settings.innerHTML="<h2>Settings</h2>";
  window.document.querySelector("main").append(settings);
  await new Promise(resolve=>window.setTimeout(resolve,0));

  const choice=settings.nextElementSibling;
  assert.ok(choice?.classList.contains("language-choice"));
  const select=choice.querySelector("select");
  select.value="hi";
  select.dispatchEvent(new window.Event("change"));
  assert.equal(window.document.documentElement.lang,"hi");
  assert.equal(settings.querySelector("h2").textContent,"सेटिंग्स");
});
