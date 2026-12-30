require("./mocks/dom.mock.js")

const { describe, it } = require("node:test")
const assert = require("node:assert")

global.BasePlugin = class {}
const CalloutsPlugin = require("../../plugin/callouts/index.js").plugin

function createCallout(marker) {
  const write = document.createElement("div")
  write.innerHTML = '<blockquote><p><span></span></p><p><a href="#">Link</a></p><div class="md-math-block">Formula</div></blockquote>'
  const quote = write.firstElementChild
  const label = quote.querySelector("span")
  label.textContent = marker
  const plugin = new CalloutsPlugin()
  plugin.utils = {
    entities: { eWrite: write, querySelectorAllInWrite: selector => write.querySelectorAll(selector) },
    eventHub: { eventType: {}, on() {} },
    exportHelper: { register() {} },
  }
  plugin.process()
  plugin.setCallouts()
  return { plugin, quote, label }
}

describe("Callouts", () => {
  it("keeps + callouts open initially and preserves manual folding during edits", () => {
    const { plugin, quote, label } = createCallout("[!caution]+ Details")
    assert.equal(label.getAttribute("data-type"), "caution Details")
    assert.ok(!quote.classList.contains("callout-folded"))
    label.click()
    plugin.setCallouts()
    assert.ok(quote.classList.contains("callout-folded"))
    label.click()
    assert.ok(!quote.classList.contains("callout-folded"))
  })

  it("opens a folded callout without making links and formulas into toggles", () => {
    const { plugin, quote, label } = createCallout("[!CAUTION]-")
    assert.ok(quote.classList.contains("callout-folded"))
    label.click()
    assert.ok(!quote.classList.contains("callout-folded"))
    quote.querySelector("a").click()
    assert.ok(!quote.classList.contains("callout-folded"))
    quote.querySelector(".md-math-block").click()
    assert.ok(!quote.classList.contains("callout-folded"))
    label.textContent = "[!CAUTION]"
    plugin.setCallouts()
    label.click()
    assert.ok(!quote.classList.contains("callout-folded"))
  })

  it("reapplies the marker when it changes and cleans up ordinary quotes", () => {
    const { plugin, quote, label } = createCallout("[!note]+")
    label.textContent = "[!note]-"
    plugin.setCallouts()
    assert.ok(quote.classList.contains("callout-folded"))
    label.textContent = "Not a callout"
    plugin.setCallouts()
    assert.ok(!quote.classList.contains("callout-folded"))
    assert.ok(!quote.classList.contains("plugin-callout"))
    assert.ok(!quote.hasAttribute("data-callout-fold"))
  })
})
