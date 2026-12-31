const { describe, it, mock } = require("node:test")
const assert = require("node:assert")

global.BasePlugin = class {}
const ResizeTablePlugin = require("../../plugin/resize_table.js").plugin

describe("Resize table styles", () => {
  for (const removeMinWidth of [false, true]) {
    it("keeps sticky headers independent of the width option " + removeMinWidth, () => {
      const plugin = new ResizeTablePlugin()
      plugin.utils = { compareVersion: mock.fn( () => 1) }
      plugin.config = { REMOVE_MIN_CELL_WIDTH: removeMinWidth }
      const original = plugin.style()
      assert.equal(original, removeMinWidth ? "table.md-table td { min-width: 1px !important; }" : undefined)
      plugin.config.STICKY_HEADER = true
      const css = plugin.style()
      assert.equal(css.includes("min-width"), removeMinWidth)
      assert.match(css, /@media screen/)
      assert.match(css, /max-height: 75vh; overflow: auto/)
      assert.match(css, /thead > tr > th\s*\{\s*position: sticky;\s*top: 0;/)
    })
  }
})
