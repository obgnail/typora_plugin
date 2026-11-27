const { describe, it, beforeEach } = require("node:test")
const assert = require("node:assert")
const mockUtils = require("./mocks/utils.mock.js")
require("./mocks/dom.mock.js")

global.BasePlugin = class {
}

function resetGlobals() {
  global.File = {
    isNode: true,
    editor: {
      library: { toggleSidebar: () => undefined, openFileInNewWindow: () => undefined },
      nodeMap: { toc: { headers: [] } },
      sourceView: { inSourceMode: false },
      UserOp: { setClipboard: () => undefined },
      toggleFocusMode: () => undefined,
      toggleTypeWriterMode: () => undefined,
    },
    megaMenu: { togglePreferencePanel: () => undefined },
    toggleSourceMode: () => undefined,
  }
  global.JSBridge = {
    invoke: async (method) => {
      if (method === "setting.loadExports") return JSON.stringify([{}, {}])
      if (method === "window.toggleDevTools") return undefined
      if (method === "setting.getThemes") {
        return { all: ["github.css", "newsprint.css", "night.css", "pixyll.css", "whitey.css"], current: "github.css" }
      }
      return undefined
    },
  }
  global.ClientCommand = {
    export: () => undefined,
    refreshViewMenu: () => undefined,
    print: () => undefined,
    setTheme: () => undefined,
    pinWindow: () => undefined,
    unpinWindow: () => undefined,
  }
}

resetGlobals()

const { plugin: CommandPalettePlugin } = require("../../plugin/command_palette/index.js")
const buildProviders = require("../../plugin/command_palette/providers.js")
const { MATCHERS } = require("../../plugin/command_palette/matchers.js")

function makeUtilsMock(overrides = {}) {
  return {
    ...mockUtils,
    getAnchorNode: () => ({ id: "anchor" }),
    show: () => undefined,
    hide: () => undefined,
    isShown: () => false,
    getPlugin: () => undefined,
    getAllPlugins: () => ({}),
    updatePluginDynamicActions: () => [],
    callPluginDynamicAction: () => undefined,
    getRecentFiles: async () => ({ files: [], folders: [] }),
    getFilePath: () => "/current/file.md",
    openFolder: () => undefined,
    openFile: () => undefined,
    scrollTo: () => undefined,
    scrollSourceView: () => undefined,
    settings: { openFolder: () => undefined },
    ...overrides,
  }
}

function makeDomEntities() {
  const overlay = document.createElement("div")
  overlay.className = "plugin-command-palette-overlay plugin-common-hidden"
  const panel = document.createElement("div")
  panel.className = "plugin-command-palette-panel"
  const input = document.createElement("input")
  input.id = "plugin-command-palette-input"
  const results = document.createElement("div")
  results.className = "plugin-command-palette-results"
  panel.appendChild(input)
  panel.appendChild(results)
  overlay.appendChild(panel)
  document.body.appendChild(overlay)
  return { overlay, input, results, panel }
}

function makeInstance({ utilsOverrides = {}, config = {} } = {}) {
  const instance = new CommandPalettePlugin()
  instance.utils = makeUtilsMock(utilsOverrides)
  instance.config = {
    HOTKEY: "ctrl+shift+p",
    DEBOUNCE_INTERVAL: 0,
    BACKSPACE_TO_HIDE: true,
    DEFAULT_INPUT: ">",
    MATCH_STRATEGY: "ranked",
    PREVIEW_MODE: "always",
    ...config,
  }
  return instance
}

function dispatchKeydown(el, key, extra = {}) {
  const ev = new window.KeyboardEvent("keydown", { key, bubbles: true, cancelable: true })
  Object.assign(ev, extra)
  el.dispatchEvent(ev)
  return ev
}

describe("State (via CommandPalettePlugin.init)", () => {
  let instance, entities

  beforeEach(() => {
    document.body.innerHTML = ""
    entities = makeDomEntities()
    instance = makeInstance()
    instance.init()
  })

  it("exposes the initial default fields", () => {
    const state = instance.state
    assert.strictEqual(state.input, "")
    assert.deepStrictEqual(state.items, [])
    assert.strictEqual(state.active, null)
    assert.strictEqual(state.loading, false)
    assert.strictEqual(state.sessionId, 0)
  })

  it("next() sets input, marks loading, and bumps sessionId", () => {
    const before = instance.state.sessionId
    instance.state.next("abc")
    assert.strictEqual(instance.state.input, "abc")
    assert.strictEqual(instance.state.loading, true)
    assert.strictEqual(instance.state.sessionId, before + 1)
  })

  it("commit() sets items, defaults active to the first item, and clears loading", () => {
    const items = [{ title: "A" }, { title: "B" }]
    instance.state.next("x")
    instance.state.commit(items)
    assert.strictEqual(instance.state.items, items)
    assert.strictEqual(instance.state.active, items[0])
    assert.strictEqual(instance.state.loading, false)
  })

  it("commit() preserves the previous active item when it still exists in the new items", () => {
    instance.state.commit([{ group: "g", title: "A" }, { group: "g", title: "B" }])
    instance.state.selectAt(1)
    instance.state.commit([{ group: "g", title: "B" }, { group: "g", title: "C" }])
    assert.strictEqual(instance.state.active.title, "B")
  })

  it("commit() falls back to the first item when the previous active is gone", () => {
    instance.state.commit([{ group: "g", title: "A" }])
    instance.state.commit([{ group: "g", title: "Z" }])
    assert.strictEqual(instance.state.active.title, "Z")
  })

  it("discard() clears items/active and loading", () => {
    instance.state.commit([{ title: "A" }])
    instance.state.discard()
    assert.deepStrictEqual(instance.state.items, [])
    assert.strictEqual(instance.state.active, null)
    assert.strictEqual(instance.state.loading, false)
  })

  it("move() wraps forward and backward", () => {
    const items = [{ title: "A" }, { title: "B" }]
    instance.state.commit(items)
    instance.state.move(1)
    assert.strictEqual(instance.state.active, items[1])
    instance.state.move(1)
    assert.strictEqual(instance.state.active, items[0]) // wraps
    instance.state.move(-1)
    assert.strictEqual(instance.state.active, items[1]) // wraps backward
  })

  it("move() with no active selects first/last depending on direction", () => {
    const items = [{ title: "A" }, { title: "B" }]
    instance.state._emit({ items, active: null })
    instance.state.move(1)
    assert.strictEqual(instance.state.active, items[0])
    instance.state._emit({ active: null })
    instance.state.move(-1)
    assert.strictEqual(instance.state.active, items[1])
  })

  it("move() is a no-op when items is empty", () => {
    instance.state.move(1)
    assert.strictEqual(instance.state.active, null)
  })

  it("reset() clears everything and bumps sessionId", () => {
    instance.state.next("q")
    instance.state.commit([{ title: "A" }])
    const before = instance.state.sessionId
    instance.state.reset()
    assert.strictEqual(instance.state.input, "")
    assert.deepStrictEqual(instance.state.items, [])
    assert.strictEqual(instance.state.active, null)
    assert.strictEqual(instance.state.loading, false)
    assert.strictEqual(instance.state.sessionId, before + 1)
  })

  it("transitions notify subscribers with (state, prevState)", () => {
    let received = null
    instance.state.subscribe((state, prevState) => received = { state, prevState })
    instance.state.next("x")
    assert.strictEqual(received.state.input, "x")
    assert.strictEqual(received.prevState.input, "")
  })

  it("subscribe() returns an unsubscribe function that stops future notifications", () => {
    let count = 0
    const unsubscribe = instance.state.subscribe(() => count++)
    instance.state.next("a")
    unsubscribe()
    instance.state.next("b")
    assert.strictEqual(count, 1)
  })

  it("notifies multiple subscribers on a transition", () => {
    instance.state.commit([{ title: "X" }])
    let a = 0, b = 0
    instance.state.subscribe(() => a++)
    instance.state.subscribe(() => b++)
    instance.state.selectAt(0)
    assert.strictEqual(a, 1)
    assert.strictEqual(b, 1)
  })
})

describe("Service", () => {
  let instance

  beforeEach(() => {
    document.body.innerHTML = ""
    makeDomEntities()
    instance = makeInstance()
    instance.init()
    // Wipe providers built from buildProviders and register controlled fakes instead.
    instance.service.providers = []
    instance.service.patterns = []
  })

  it("registerProviders sorts patterns by descending length", () => {
    instance.registerProviders(
      { prefix: ">", fetch: async () => [] },
      { prefix: ">>", fetch: async () => [] },
      { prefix: "#", fetch: async () => [] },
    )
    assert.deepStrictEqual(instance.service.patterns.map(e => String(e.pattern)), ["/^\\>\\>/", "/^\\>/", "/^\\#/"])
  })

  it("resolveInput strips the longest matching prefix first", () => {
    instance.registerProviders(
      { prefix: ">", fetch: async () => [] },
      { prefix: ">>", fetch: async () => [] },
    )
    const resolved = instance.service._resolveInput(">>hello")
    assert.strictEqual(resolved.prefix, ">>")
    assert.strictEqual(resolved.query, "hello")
  })

  it("resolveInput falls back to prefix '' when nothing matches", () => {
    instance.registerProviders({ prefix: "#", fetch: async () => [] })
    const resolved = instance.service._resolveInput("plain text")
    assert.strictEqual(resolved.prefix, "")
    assert.strictEqual(resolved.query, "plain text")
  })

  it("resolveInput trims whitespace around the raw input and the remaining query", () => {
    instance.registerProviders({ prefix: ">", fetch: async () => [] })
    const resolved = instance.service._resolveInput("  >  hello  ")
    assert.strictEqual(resolved.query, "hello")
  })

  it("parseKeywords lowercases, splits on whitespace, and filters empties", () => {
    const resolved = instance.service._resolveInput("  Foo   BAR\tbaz  ")
    assert.deepStrictEqual(resolved.keywords, ["foo", "bar", "baz"])
  })

  it("parseKeywords returns [] for an empty/whitespace-only query", () => {
    const resolved = instance.service._resolveInput("   ")
    assert.deepStrictEqual(resolved.keywords, [])
  })

  it("fetchItems only invokes providers whose prefix matches", async () => {
    const calledA = []
    const calledB = []
    instance.registerProviders(
      {
        prefix: ">", fetch: async () => {
          calledA.push(1)
          return [{ title: "a" }]
        },
      },
      {
        prefix: "#", fetch: async () => {
          calledB.push(1)
          return [{ title: "b" }]
        },
      },
    )
    await instance.service.fetchItems(">")
    assert.strictEqual(calledA.length, 1)
    assert.strictEqual(calledB.length, 0)
  })

  it("fetchItems skips keyword filtering for dynamic providers", async () => {
    instance.registerProviders({ prefix: ":", dynamic: true, fetch: async () => [{ title: "Go to line 5" }] })
    const items = await instance.service.fetchItems(":5")
    assert.strictEqual(items.length, 1)
  })

  it("fetchItems skips keyword filtering when keywords is empty", async () => {
    instance.registerProviders({ prefix: "", fetch: async () => [{ title: "Tab A" }, { title: "Tab B" }] })
    const items = await instance.service.fetchItems("")
    assert.strictEqual(items.length, 2)
  })

  it("fetchItems filters non-dynamic providers requiring ALL keywords to match (case-insensitively)", async () => {
    instance.registerProviders({
      prefix: "",
      fetch: async () => [{ title: "Alpha Beta" }, { title: "Alpha Only" }, { title: "Nothing" }],
    })
    const items = await instance.service.fetchItems("alpha beta")
    assert.deepStrictEqual(items.map(i => i.title), ["Alpha Beta"])
  })

  it("fetchItems flatMaps results across multiple providers sharing the same prefix", async () => {
    instance.registerProviders(
      { prefix: ">", fetch: async () => [{ title: "P1" }] },
      { prefix: ">", fetch: async () => [{ title: "P2" }] },
    )
    const items = await instance.service.fetchItems(">")
    assert.deepStrictEqual(items.map(i => i.title), ["P1", "P2"])
  })

  it("fetchItems does not propagate a rejection when a provider's fetch throws", async () => {
    instance.registerProviders({
      prefix: ">", fetch: async () => {
        throw new Error("boom")
      },
    })
    const items = await instance.service.fetchItems(">")
    assert.strictEqual(items.length, 0)
  })

  it("parseKeywords deduplicates keywords", () => {
    const resolved = instance.service._resolveInput("foo foo FOO")
    assert.deepStrictEqual(resolved.keywords, ["foo"])
  })

  it("fetchItems attaches match ranges for the ranked strategy", async () => {
    instance.registerProviders({ prefix: "", fetch: async () => [{ title: "Alpha Beta" }] })
    const items = await instance.service.fetchItems("beta")
    assert.deepStrictEqual(items[0].matches.title, [[6, 10]])
  })

  it("fetchItems attaches empty matches for dynamic providers and empty keywords", async () => {
    instance.registerProviders({ prefix: "", dynamic: true, fetch: async () => [{ title: "A" }] })
    const items = await instance.service.fetchItems("x zzz")
    assert.deepStrictEqual(items[0].matches, undefined)
  })

  it("fuzzy strategy matches non-contiguous subsequences and records merged ranges", async () => {
    instance.service.setMatcher(MATCHERS.fuzzy)
    instance.registerProviders({ prefix: "", fetch: async () => [{ title: "export commands" }] })
    const items = await instance.service.fetchItems("ec")
    assert.strictEqual(items.length, 1)
    assert.deepStrictEqual(items[0].matches.title, [[0, 1], [7, 8]])
  })

  it("fuzzy strategy merges consecutive hits into a single range", async () => {
    instance.service.setMatcher(MATCHERS.fuzzy)
    instance.registerProviders({ prefix: "", fetch: async () => [{ title: "export commands" }] })
    const items = await instance.service.fetchItems("exp")
    assert.deepStrictEqual(items[0].matches.title, [[0, 3]])
  })

  it("fuzzy strategy rejects items where the keyword is not a subsequence", async () => {
    instance.service.setMatcher(MATCHERS.fuzzy)
    instance.registerProviders({ prefix: "", fetch: async () => [{ title: "export" }] })
    const items = await instance.service.fetchItems("ce")
    assert.strictEqual(items.length, 0)
  })
})

describe("View", () => {
  let instance, entities

  beforeEach(() => {
    document.body.innerHTML = ""
    entities = makeDomEntities()
    instance = makeInstance()
    instance.init()
  })

  it("shows 'Searching...' when items is empty and loading is true", () => {
    instance.view.render({ items: [], loading: true, active: null }, null)
    assert.match(entities.results.innerHTML, /Searching\.\.\./)
  })

  it("shows 'No matching results' when items is empty and loading is false", () => {
    instance.view.render({ items: [], loading: false, active: null }, null)
    assert.match(entities.results.innerHTML, /No matching results/)
  })

  it("renders one .plugin-command-palette-item per item and marks the active one", () => {
    const items = [{ title: "Foo" }, { title: "Bar" }]
    instance.view.render({ items, loading: false, active: items[1], activeIndex: 1 }, null)
    const nodes = entities.results.querySelectorAll(".plugin-command-palette-item")
    assert.strictEqual(nodes.length, 2)
    assert.strictEqual(nodes[1].classList.contains("active"), true)
    assert.strictEqual(nodes[0].classList.contains("active"), false)
  })

  it("HTML-escapes item titles", () => {
    const items = [{ title: "<img src=x>" }]
    instance.view.render({ items, loading: false, active: items[0], activeIndex: 0 }, null)
    assert.ok(!entities.results.innerHTML.includes("<img"))
    assert.ok(entities.results.innerHTML.includes("&lt;img"))
  })

  it("highlights match ranges with <b> and escapes non-matched segments", () => {
    const items = [{ title: "Alpha (Beta)", matches: { title: [[6, 11]] } }]
    instance.view.render({ items, loading: false, active: items[0], activeIndex: 0 }, null)
    assert.match(entities.results.innerHTML, /Alpha <b>\(Beta<\/b>\)/)
  })

  it("merges overlapping ranges into a single <b> segment", () => {
    const items = [{ title: "abstract", matches: { title: [[0, 2], [1, 3]] } }]
    instance.view.render({ items, loading: false, active: items[0], activeIndex: 0 }, null)
    assert.match(entities.results.innerHTML, /<b>abs<\/b>tract/)
  })

  it("escapes HTML inside highlighted segments", () => {
    const items = [{ title: "<img>", matches: { title: [[0, 5]] } }]
    instance.view.render({ items, loading: false, active: items[0], activeIndex: 0 }, null)
    assert.ok(!entities.results.innerHTML.includes("<img"))
    assert.match(entities.results.innerHTML, /<b>&lt;img&gt;<\/b>/)
  })

  it("renders items without matches without highlighting", () => {
    const items = [{ title: "Plain" }]
    instance.view.render({ items, loading: false, active: items[0], activeIndex: 0 }, null)
    assert.ok(!entities.results.innerHTML.includes("<b>"))
  })

  it("render() only updates active class (not full HTML) when items/loading are unchanged but active differs", () => {
    const items = [{ title: "Foo" }, { title: "Bar" }]
    const prevState = { items, loading: false, active: items[0], activeIndex: 0 }
    instance.view.render(prevState, null)
    const htmlBefore = entities.results.innerHTML
    const nextState = { items, loading: false, active: items[1], activeIndex: 1 }
    instance.view.render(nextState, prevState)
    const nodes = entities.results.querySelectorAll(".plugin-command-palette-item")
    assert.strictEqual(nodes[0].classList.contains("active"), false)
    assert.strictEqual(nodes[1].classList.contains("active"), true)
    // structure/text should be identical, only classes toggled
    assert.strictEqual(htmlBefore.replace(/active/g, "").replace(/\s/g, "").length, entities.results.innerHTML.replace(/active/g, "").replace(/\s/g, "").length)
  })
})

describe("CommandPalettePlugin - lifecycle", () => {
  it("hotkey() binds the configured HOTKEY to call", () => {
    const instance = makeInstance({ config: { HOTKEY: "ctrl+p" } })
    const hotkeys = instance.hotkey()
    assert.strictEqual(hotkeys[0].hotkey, "ctrl+p")
    assert.strictEqual(hotkeys[0].callback, instance.call)
  })

  it("html() produces the overlay/input/results structure, initially hidden", () => {
    const instance = makeInstance()
    const html = instance.html()
    assert.match(html, /plugin-command-palette-overlay plugin-common-hidden/)
    assert.match(html, /id="plugin-command-palette-input"/)
    assert.match(html, /plugin-command-palette-results/)
  })

  it("style() returns true", () => {
    const instance = makeInstance()
    assert.strictEqual(instance.style(), true)
  })

  it("init() wires entities, state, service (with providers), and view; view is subscribed to state", () => {
    document.body.innerHTML = ""
    makeDomEntities()
    const instance = makeInstance()
    instance.init()
    assert.ok(instance.entities.overlay)
    assert.ok(instance.entities.input)
    assert.ok(instance.entities.results)
    assert.ok(instance.state)
    assert.ok(instance.service.providers.length > 0) // buildProviders() registered several
    assert.ok(instance.view)
    // Verify the state->view wiring by checking a transition triggers a render side effect
    instance.state.commit([{ title: "X" }])
    assert.match(instance.entities.results.innerHTML, /X/)
  })

  it("registerProviders() delegates to service.registerProviders()", () => {
    document.body.innerHTML = ""
    makeDomEntities()
    const instance = makeInstance()
    instance.init()
    const before = instance.service.providers.length
    instance.registerProviders({ prefix: "!", fetch: async () => [] })
    assert.strictEqual(instance.service.providers.length, before + 1)
  })
})

describe("CommandPalettePlugin - show/hide/call/_search", () => {
  let instance, entities

  beforeEach(() => {
    document.body.innerHTML = ""
    entities = makeDomEntities()
  })

  it("call() shows when hidden, hides when shown (based on utils.isShown)", async () => {
    let shown = false
    instance = makeInstance({
      utilsOverrides: {
        isShown: () => shown,
        show: () => shown = true,
        hide: () => shown = false,
      },
    })
    instance.init()
    instance.process()
    await instance.call() // was hidden -> show()
    assert.strictEqual(shown, true)
    await instance.call() // was shown -> hide()
    assert.strictEqual(shown, false)
  })

  it("show() saves selection, captures anchor, un-hides overlay, and defaults input to '>'", async () => {
    const calls = []
    instance = makeInstance({
      utilsOverrides: {
        getSelectionManager: () => ({ save: () => calls.push("save"), restore: () => undefined }),
        getAnchorNode: () => {
          calls.push("anchor")
          return { id: "n" }
        },
        show: () => calls.push("show"),
      },
    })
    instance.init()
    instance.process()
    await instance.show()
    assert.deepStrictEqual(calls, ["save", "anchor", "show"])
    assert.strictEqual(instance.entities.input.value, ">")
  })

  it("show() accepts a custom initial input", async () => {
    instance = makeInstance()
    instance.init()
    instance.process()
    await instance.show("#")
    assert.strictEqual(instance.entities.input.value, "#")
  })

  it("setQuery() updates the view value, focuses input, and calls _search()", async () => {
    instance = makeInstance()
    instance.init()
    instance.process()
    let focused = false
    instance.entities.input.focus = () => focused = true
    await instance.setQuery("abc")
    assert.strictEqual(instance.entities.input.value, "abc")
    assert.strictEqual(focused, true)
    assert.strictEqual(instance.state.input, "abc")
  })

  it("_close() hides overlay, clears input, resets state, and bumps sessionId", async () => {
    instance = makeInstance()
    instance.init()
    instance.process()
    await instance.setQuery("hello")
    const sessionBefore = instance.state.sessionId
    instance._close()
    assert.strictEqual(instance.state.input, "")
    assert.deepStrictEqual(instance.state.items, [])
    assert.strictEqual(instance.state.active, null)
    assert.strictEqual(instance.state.loading, false)
    assert.ok(instance.state.sessionId > sessionBefore)
    assert.strictEqual(instance.entities.input.value, "")
  })

  it("_search sets loading true immediately, then resolves items/active/loading", async () => {
    instance = makeInstance()
    instance.init()
    instance.process()
    instance.service.providers = []
    instance.service.patterns = []
    let resolveFetch
    instance.registerProviders({
      prefix: "",
      dynamic: true,
      fetch: () => new Promise(res => resolveFetch = res),
    })
    const promise = instance._search("hello")
    assert.strictEqual(instance.state.loading, true)
    resolveFetch([{ title: "Result" }])
    await promise
    assert.strictEqual(instance.state.loading, false)
    assert.strictEqual(instance.state.items.length, 1)
    assert.strictEqual(instance.state.active, instance.state.items[0])
  })

  it("_search discards a stale (out-of-order) resolution when a newer _search has already started", async () => {
    instance = makeInstance()
    instance.init()
    instance.process()
    instance.service.providers = []
    instance.service.patterns = []
    let resolveFirst, resolveSecond
    let callCount = 0
    instance.registerProviders({
      prefix: "",
      fetch: () => {
        callCount++
        return callCount === 1
          ? new Promise(res => resolveFirst = res)
          : new Promise(res => resolveSecond = res)
      },
    })
    const firstSearch = instance._search("first")
    const secondSearch = instance._search("second") // bumps sessionId before first resolves
    resolveSecond([{ title: "Second Result" }])
    await secondSearch
    resolveFirst([{ title: "First Result (stale)" }])
    await firstSearch
    assert.strictEqual(instance.state.items.length, 1)
    assert.strictEqual(instance.state.items[0].title, "Second Result")
  })

  it("_search catches a rejected fetchItems and resets items to [] when still the current session", async () => {
    instance = makeInstance()
    instance.init()
    instance.process()
    instance.service.providers = []
    instance.service.patterns = []
    instance.registerProviders({
      prefix: "", fetch: async () => {
        throw new Error("fail")
      },
    })
    const originalError = console.error
    let loggedArgs = null
    console.error = (...args) => loggedArgs = args
    try {
      await instance._search("x")
    } finally {
      console.error = originalError
    }
    assert.ok(loggedArgs)
    assert.deepStrictEqual(instance.state.items, [])
    assert.strictEqual(instance.state.loading, false)
  })

  it("_search does not clobber newer state when a stale error resolves after a newer search started", async () => {
    instance = makeInstance()
    instance.init()
    instance.process()
    instance.service.providers = []
    instance.service.patterns = []
    let rejectFirst
    let callCount = 0
    instance.registerProviders({
      prefix: "",
      dynamic: true,
      fetch: () => {
        callCount++
        if (callCount === 1) return new Promise((_, rej) => rejectFirst = rej)
        return Promise.resolve([{ title: "Fresh" }])
      },
    })
    const originalError = console.error
    console.error = () => undefined
    try {
      const firstSearch = instance._search("first")
      const secondSearch = instance._search("second")
      await secondSearch
      rejectFirst(new Error("stale failure"))
      await firstSearch.catch(() => undefined)
    } finally {
      console.error = originalError
    }
    assert.strictEqual(instance.state.items.length, 1)
    assert.strictEqual(instance.state.items[0].title, "Fresh")
  })
})

describe("CommandPalettePlugin - _preview/_execute", () => {
  let instance

  beforeEach(() => {
    document.body.innerHTML = ""
    makeDomEntities()
    instance = makeInstance()
    instance.init()
    instance.process()
  })

  it("_preview calls the active item's preview() with a state snapshot and re-focuses input", () => {
    let previewArg = null
    let focused = false
    instance.entities.input.focus = () => focused = true
    instance.state.commit([{ title: "X", preview: (s) => previewArg = s }])
    instance._preview()
    assert.ok(previewArg)
    assert.strictEqual(focused, true)
  })

  it("_preview does not throw when the active item has no preview()", () => {
    instance.state.commit([{ title: "X" }])
    assert.doesNotThrow(() => instance._preview())
  })

  it("_execute calls action() and closes when action() does not return false", async () => {
    let actionCalled = false
    instance.state.commit([{ title: "X", action: () => actionCalled = true }])
    let hidden = false
    instance.utils.hide = () => hidden = true
    await instance._execute()
    assert.strictEqual(actionCalled, true)
    assert.strictEqual(hidden, true)
  })

  it("_execute does NOT close when action() explicitly returns false", async () => {
    instance.state.commit([{ title: "X", action: () => false }])
    let hidden = false
    instance.utils.hide = () => hidden = true
    await instance._execute()
    assert.strictEqual(hidden, false)
  })
})

describe("CommandPalettePlugin - keyboard/click handling", () => {
  let instance

  beforeEach(async () => {
    document.body.innerHTML = ""
    makeDomEntities()
    instance = makeInstance()
    instance.init()
    instance.process()
    instance.service.providers = []
    instance.service.patterns = []
    instance.registerProviders({
      prefix: "",
      fetch: async () => [{ title: "Item A", action: () => undefined }, { title: "Item B", action: () => undefined }],
    })
    await instance._search("")
  })

  it("ArrowDown moves active forward (wrapping) and triggers preview", () => {
    const [first, second] = instance.state.items
    assert.strictEqual(instance.state.active, first)
    dispatchKeydown(instance.entities.input, "ArrowDown")
    assert.strictEqual(instance.state.active, second)
    dispatchKeydown(instance.entities.input, "ArrowDown")
    assert.strictEqual(instance.state.active, first) // wraps
  })

  it("ArrowUp moves active backward (wrapping)", () => {
    const [first, second] = instance.state.items
    dispatchKeydown(instance.entities.input, "ArrowUp")
    assert.strictEqual(instance.state.active, second) // wraps to last
  })

  it("ArrowDown/ArrowUp are no-ops when items is empty", () => {
    instance.state.discard()
    dispatchKeydown(instance.entities.input, "ArrowDown")
    assert.strictEqual(instance.state.active, null)
  })

  it("Escape hides the palette", () => {
    let hidden = false
    instance.utils.hide = () => hidden = true
    dispatchKeydown(instance.entities.input, "Escape")
    assert.strictEqual(hidden, true)
  })

  it("Backspace on empty input hides only when BACKSPACE_TO_HIDE is true", () => {
    instance.entities.input.value = ""
    let hidden = false
    instance.utils.hide = () => hidden = true
    dispatchKeydown(instance.entities.input, "Backspace")
    assert.strictEqual(hidden, true)
  })

  it("Backspace on empty input does nothing when BACKSPACE_TO_HIDE is false", () => {
    instance.config.BACKSPACE_TO_HIDE = false
    instance.entities.input.value = ""
    let hidden = false
    instance.utils.hide = () => hidden = true
    dispatchKeydown(instance.entities.input, "Backspace")
    assert.strictEqual(hidden, false)
  })

  it("Enter with items present and query in sync triggers action directly (no re-search)", async () => {
    let actionCalled = false
    instance.state._emit({
      items: [{ title: "Item A", action: () => actionCalled = true }],
      active: null,
      query: instance.entities.input.value,
      loading: false,
    })
    instance.state.selectAt(0)
    dispatchKeydown(instance.entities.input, "Enter")
    await Promise.resolve()
    assert.strictEqual(actionCalled, true)
  })

  it("Enter with items.length === 0 and not loading is a no-op", () => {
    instance.state.discard()
    let hidden = false
    instance.utils.hide = () => hidden = true
    dispatchKeydown(instance.entities.input, "Enter")
    assert.strictEqual(hidden, false)
  })

  it("all keydown handling is skipped while inputHandler.isComposing() is true", () => {
    instance.inputHandler.isComposing = () => true
    let hidden = false
    instance.utils.hide = () => hidden = true
    dispatchKeydown(instance.entities.input, "Escape")
    assert.strictEqual(hidden, false)
  })

  it("clicking a .plugin-command-palette-item selects it and triggers action", () => {
    let actionCalled = false
    let capturedActive = null
    const items = [
      { title: "Item A", action: () => undefined },
      {
        title: "Item B",
        action: (state) => {
          actionCalled = true
          capturedActive = state.active
          return false
        },
      },
    ]
    instance.state.commit(items)
    const itemEl = instance.entities.results.querySelectorAll(".plugin-command-palette-item")[1]
    itemEl.dispatchEvent(new window.MouseEvent("click", { bubbles: true }))
    assert.strictEqual(actionCalled, true)
    assert.strictEqual(capturedActive, items[1])
    assert.strictEqual(instance.state.active, items[1])
  })

  it("clicking the overlay outside the panel hides; clicking inside the panel does not", () => {
    let hidden = false
    instance.utils.hide = () => hidden = true
    instance.entities.overlay.dispatchEvent(new window.MouseEvent("click", { bubbles: true }))
    assert.strictEqual(hidden, true)

    hidden = false
    const panel = instance.entities.overlay.querySelector(".plugin-command-palette-panel")
    panel.dispatchEvent(new window.MouseEvent("click", { bubbles: true }))
    assert.strictEqual(hidden, false)
  })
})

describe("buildProviders", () => {
  beforeEach(() => resetGlobals())

  function getProvider(providers, name) {
    return providers.find(p => p.name === name)
  }

  it("Tabs provider returns [] when window_tab plugin/tab manager is absent", async () => {
    const utils = makeUtilsMock({ getPlugin: () => undefined })
    const providers = buildProviders(utils, {})
    const items = await getProvider(providers, "Tab").fetch()
    assert.deepStrictEqual(items, [])
  })

  it("Tabs provider maps tabs to {title, action} and action() calls switchByPath", async () => {
    let switched = null
    const utils = makeUtilsMock({
      getPlugin: () => ({ tab: { tabs: [{ path: "/a.md" }, { path: "/b.md" }], switchByPath: (p) => switched = p } }),
    })
    const providers = buildProviders(utils, {})
    const items = await getProvider(providers, "Tab").fetch()
    assert.strictEqual(items.length, 2)
    items[1].action()
    assert.strictEqual(switched, "/b.md")
  })

  it("Recent Files provider returns [] when File.isNode is false", async () => {
    global.File.isNode = false
    const utils = makeUtilsMock()
    const providers = buildProviders(utils, {})
    const items = await getProvider(providers, "File").fetch()
    assert.deepStrictEqual(items, [])
  })

  it("Recent Files provider excludes the current file and separates folder/file actions", async () => {
    let opened = null
    const utils = makeUtilsMock({
      getFilePath: () => "/current.md",
      getRecentFiles: async () => ({
        folders: [{ path: "/dir1" }, { path: null }],
        files: [{ path: "/current.md" }, { path: "/other.md" }],
      }),
      openFolder: (p) => opened = ["folder", p],
      openFile: (p) => opened = ["file", p],
    })
    const providers = buildProviders(utils, {})
    const items = await getProvider(providers, "File").fetch()
    const titles = items.map(i => i.title)
    assert.ok(titles.includes("dir1"))
    assert.ok(!titles.includes("current.md"))
    assert.ok(titles.includes("other.md"))

    items.find(i => i.title === "dir1").action()
    assert.deepStrictEqual(opened, ["folder", "/dir1"])
    items.find(i => i.title === "other.md").action()
    assert.deepStrictEqual(opened, ["file", "/other.md"])
  })

  it("Plugins provider only includes plugins that expose a call() method", async () => {
    const utils = makeUtilsMock({
      getAllPlugins: () => ({
        p1: { call: () => undefined, pluginName: "P1" },
        p2: { pluginName: "P2" }, // no call -> excluded
      }),
      updatePluginDynamicActions: () => [],
    })
    const providers = buildProviders(utils, { getAnchor: () => null })
    const items = await getProvider(providers, "Action").fetch()
    assert.strictEqual(items.length, 1)
    assert.match(items[0].title, /P1/)
  })

  it("Plugins provider emits a fallback item when a plugin has no actions", async () => {
    const utils = makeUtilsMock({
      getAllPlugins: () => ({ p1: { call: () => undefined, pluginName: "P1" } }),
      updatePluginDynamicActions: () => [],
    })
    const providers = buildProviders(utils, { getAnchor: () => null })
    const items = await getProvider(providers, "Action").fetch()
    assert.strictEqual(items.length, 1)
    assert.match(items[0].title, /P1/)
    assert.match(items[0].subtitle, /P1 · p1/)
  })

  it("Plugins provider emits one item per action, filtering act_disabled/act_hidden, with correct action call", async () => {
    let calledWith = null
    const utils = makeUtilsMock({
      getAllPlugins: () => ({
        p1: {
          call: () => undefined,
          pluginName: "P1",
          staticActions: [{ act_name: "Static1", act_value: "s1" }],
        },
      }),
      updatePluginDynamicActions: () => [
        { act_name: "Dyn1", act_value: "d1" },
        { act_name: "Dyn2", act_value: "d2", act_disabled: true },
      ],
      callPluginDynamicAction: (fixedName, actValue, anchor) => calledWith = [fixedName, actValue, anchor],
    })
    const providers = buildProviders(utils, { getAnchor: () => "ANCHOR" })
    const items = await getProvider(providers, "Action").fetch()
    assert.strictEqual(items.length, 2) // Static1 + Dyn1 (Dyn2 filtered out)
    items[0].action()
    assert.deepStrictEqual(calledWith, ["p1", "s1", "ANCHOR"])
  })

  it("Theme provider returns theme", async () => {
    global.JSBridge.invoke = async (method) => {
      if (method === "setting.getThemes") return { all: ["theme1.css", "theme2.css"] }
      if (method === "setting.loadExports") return JSON.stringify([{}, {}])
      return undefined
    }
    const utils = makeUtilsMock()
    const providers = buildProviders(utils, {})
    const items = await getProvider(providers, "Theme").fetch()
    const titles = items.map(i => i.title)
    assert.ok(titles.includes("theme1"))
    assert.ok(titles.includes("theme2"))
  })

  it("Commands provider's 'Copy File Path' action writes the current file path to the clipboard", async () => {
    let clipboardValue = null
    global.File.editor.UserOp.setClipboard = (a, b, val) => clipboardValue = val
    const utils = makeUtilsMock({ getFilePath: () => "/foo/bar.md" })
    const providers = buildProviders(utils, {})
    const items = await getProvider(providers, "Command").fetch()
    items.find(i => i.title === "Copy File Path").action()
    assert.strictEqual(clipboardValue, "/foo/bar.md")
  })

  it("Commands provider's 'Mode: Source Code' action calls File.toggleSourceMode", async () => {
    let toggled = false
    global.File.toggleSourceMode = () => toggled = true
    const utils = makeUtilsMock()
    const providers = buildProviders(utils, {})
    const items = await getProvider(providers, "Command").fetch()
    items.find(i => i.title === "Mode: Source Code").action()
    assert.strictEqual(toggled, true)
  })

  it("Outline provider skips headers without attributes/cid and builds titles from pattern+text", async () => {
    let scrolledTo = null

    function get(attr) {
      return this.attributes?.[attr]
    }

    global.File.editor.nodeMap.toc.headers = [
      { attributes: { pattern: "H1: {0}", text: "Intro" }, cid: "c1" },
      { attributes: null, cid: "c2" }, // skipped: no attributes
      { attributes: { pattern: "H2: {0}", text: "NoCid" } }, // skipped: no cid
    ].map(e => ({ ...e, get }))
    global.File.editor.nodeMap.foot_list = []
    const utils = makeUtilsMock({ scrollTo: (cid) => scrolledTo = cid })
    const providers = buildProviders(utils, {})
    const items = await getProvider(providers, "Symbol").fetch()
    assert.strictEqual(items.length, 1)
    assert.strictEqual(items[0].title, "H1: Intro")
    items[0].action()
    assert.strictEqual(scrolledTo, "c1")
  })

  it("Go to Line provider returns a placeholder no-op item for non-numeric/<=0 input", async () => {
    const utils = makeUtilsMock()
    const providers = buildProviders(utils, {})
    const provider = getProvider(providers, "Line")
    assert.strictEqual(provider.dynamic, true)
    const items1 = await provider.fetch("abc")
    assert.match(items1[0].title, /Type a line number/)
    const items2 = await provider.fetch("-5")
    assert.match(items2[0].title, /Type a line number/)
  })

  it("Go to Line provider returns a navigable item for a valid positive integer, toggling source mode first if needed", async () => {
    let toggledSourceMode = false
    let scrolledLine = null
    global.File.editor.sourceView.inSourceMode = false
    global.File.toggleSourceMode = () => {
      toggledSourceMode = true
      global.File.editor.sourceView.inSourceMode = true
    }
    const utils = makeUtilsMock({ scrollSourceView: (line) => scrolledLine = line })
    const providers = buildProviders(utils, {})
    const provider = getProvider(providers, "Line")
    const items = await provider.fetch("42")
    assert.strictEqual(items[0].title, "Go to Line 42")
    items[0].action()
    assert.strictEqual(toggledSourceMode, true)
    assert.strictEqual(scrolledLine, 42)
  })

  it("Go to Line provider's action does not re-toggle source mode when already in source mode", async () => {
    let toggleCalls = 0
    global.File.editor.sourceView.inSourceMode = true
    global.File.toggleSourceMode = () => toggleCalls++
    const utils = makeUtilsMock({ scrollSourceView: () => undefined })
    const providers = buildProviders(utils, {})
    const provider = getProvider(providers, "Line")
    const items = await provider.fetch("7")
    items[0].action()
    assert.strictEqual(toggleCalls, 0)
  })

  it("Help provider returns the fixed help list; each action() calls context.setQuery(prefix) and returns false", async () => {
    let setInputArg = null
    const utils = makeUtilsMock()
    const providers = buildProviders(utils, { setQuery: v => setInputArg = v, getProviders: () => providers })
    const items = await getProvider(providers, "Help").fetch()
    assert.ok(items.length >= 5)
    const result = items[2].action()
    assert.strictEqual(result, false)
    assert.strictEqual(setInputArg, ">")
  })
})

describe("CommandPalettePlugin - PREVIEW_MODE gating", () => {
  let instance, previewCalls

  const setup = async (mode) => {
    document.body.innerHTML = ""
    makeDomEntities()
    previewCalls = 0
    instance = makeInstance({ config: { PREVIEW_MODE: mode } })
    instance.init()
    instance.process()
    instance.service.providers = []
    instance.service.patterns = []
    instance.registerProviders({
      prefix: "",
      fetch: async () => [
        { title: "A", preview: () => previewCalls++ },
        { title: "B", preview: () => previewCalls++ },
      ],
    })
  }

  it("_search previews the first item when PREVIEW_MODE is 'always'", async () => {
    await setup("always")
    await instance._search("")
    assert.strictEqual(previewCalls, 1)
  })

  it("_search does not preview when PREVIEW_MODE is 'navigate' or 'never'", async () => {
    for (const mode of ["navigate", "never"]) {
      await setup(mode)
      await instance._search("")
      assert.strictEqual(previewCalls, 0)
    }
  })

  it("ArrowDown previews when PREVIEW_MODE is 'always' or 'navigate'", async () => {
    for (const mode of ["always", "navigate"]) {
      await setup(mode)
      await instance._search("")
      previewCalls = 0
      dispatchKeydown(instance.entities.input, "ArrowDown")
      assert.strictEqual(previewCalls, 1)
    }
  })

  it("ArrowDown does not preview when PREVIEW_MODE is 'never'", async () => {
    await setup("never")
    await instance._search("")
    dispatchKeydown(instance.entities.input, "ArrowDown")
    assert.strictEqual(previewCalls, 0)
  })
})

describe("CommandPalettePlugin - cancel() restore semantics", () => {
  let instance

  const setup = async () => {
    const calls = []
    const anchorEl = document.createElement("div")
    document.body.innerHTML = ""
    makeDomEntities()
    instance = makeInstance({
      utilsOverrides: {
        getSelectionManager: () => ({ save: () => undefined, restore: () => calls.push("restoreSelection") }),
        getAnchorNode: () => [anchorEl], // jQuery-like: has length and [0]
        scrollTo: (el) => calls.push(["scrollTo", el]),
      },
    })
    instance.init()
    instance.process()
    await instance.show()
    return { calls, anchorEl }
  }

  it("cancel() restores selection and scrolls back to the captured anchor, then closes", async () => {
    const { calls, anchorEl } = await setup()
    calls.length = 0
    instance.cancel()
    assert.strictEqual(calls[0], "restoreSelection")
    assert.deepStrictEqual(calls[1], ["scrollTo", anchorEl])
  })

  it("_execute() closes without restoring (the action's jump is kept)", async () => {
    const { calls } = await setup()
    calls.length = 0
    instance.state.commit([{ title: "X", action: () => undefined }])
    await instance._execute()
    assert.deepStrictEqual(calls, [])
  })

  it("cancel() skips scrollTo when no anchor was captured", async () => {
    const { calls } = await setup()
    calls.length = 0
    instance.sessionContext = { capture: () => undefined, restore: () => calls.push("restoreSelection"), getAnchor: () => undefined }
    // simulate restore() with no anchor: selection restored, no scroll
    instance.cancel()
    assert.deepStrictEqual(calls, ["restoreSelection"])
  })
})

describe("CommandPalettePlugin - RESTORE_LAST_QUERY", () => {
  let instance

  const setup = async (restore) => {
    document.body.innerHTML = ""
    makeDomEntities()
    instance = makeInstance({ config: { RESTORE_LAST_QUERY: restore, DEFAULT_INPUT: ">" } })
    instance.init()
    instance.process()
    instance.service.providers = []
    instance.service.patterns = []
    instance.registerProviders(
      {
        prefix: "@",
        fetch: async (query) => [{ title: `symbol:${query}`, action: () => undefined }],
      },
      {
        prefix: "",
        fetch: async (query) => [{ title: `result:${query}`, action: () => undefined }],
      },
    )
    await instance.show()
  }

  it("restores the last query on reopen when enabled", async () => {
    await setup(true)
    await instance._search("@hook")
    instance.cancel()
    await instance.show()
    assert.strictEqual(instance.entities.input.value, "@hook")
    assert.strictEqual(instance.state.items[0].title, "symbol:hook")
  })

  it("falls back to DEFAULT_INPUT when enabled but nothing was typed (first open)", async () => {
    await setup(true)
    assert.strictEqual(instance.entities.input.value, ">")
  })

  it("clears the input on close when disabled", async () => {
    await setup(false)
    await instance._search("@hook")
    instance.cancel()
    assert.strictEqual(instance.entities.input.value, "")
    await instance.show()
    assert.strictEqual(instance.entities.input.value, ">")
  })

  it("explicit show(input) overrides the remembered query", async () => {
    await setup(true)
    await instance._search("@hook")
    instance.cancel()
    await instance.show("?")
    assert.strictEqual(instance.entities.input.value, "?")
  })

  it("remembers the query after _execute() too", async () => {
    await setup(true)
    await instance._search("@hook")
    instance.state.commit([{ title: "X", action: () => undefined }])
    await instance._execute()
    await instance.show()
    assert.strictEqual(instance.entities.input.value, "@hook")
  })
})
