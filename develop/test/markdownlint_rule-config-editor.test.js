const { describe, it } = require("node:test")
const assert = require("node:assert")
const proxyquire = require("proxyquire")

const { RULES, ALIAS_MAP, DEFAULT_VALUES } = require("../../plugin/markdownlint/rule-definitions.js")

const { openRuleConfigEditor, normalizeConfig } = proxyquire("../../plugin/markdownlint/rule-config-editor.js", {
  "./config-schema.js": { SCHEMA: [], FIELD_RULES: {}, FIELD_PARSERS: {} },
})

const CANONICAL = Object.keys(RULES)[0]  // e.g. "MD001"
const ALIAS = RULES[CANONICAL].aliases[0]  // e.g. "heading-increment"

const createUtils = (overrides = {}) => ({
  settings: {
    read: async () => ({ markdownlint: { RULE_CONFIG: {} } }),
    save: async () => void 0,
    handle: async () => void 0,
  },
  formDialog: {
    modal: async () => ({ response: 0, data: {} }),
    refresh: async () => void 0,
  },
  notification: { show: () => void 0 },
  Package: {
    Path: { resolve: p => p },
    FsExtra: { readJsonSync: () => null },
  },
  minimize: (data) => data,
  openUrl: () => void 0,
  createConsecutiveAction: (opts) => opts.onConfirmed,
  ...overrides,
})

const i18n = { _t: (scope, key) => `${scope}.${key}` }

describe("rule-config-editor.js - normalizeConfig", () => {
  it("normalizes MD### keys to uppercase", () => {
    assert.deepStrictEqual(normalizeConfig({ [CANONICAL.toLowerCase()]: false }), { [CANONICAL]: false })
  })

  it("maps kebab-case aliases to canonical rule names", () => {
    assert.deepStrictEqual(normalizeConfig({ [ALIAS]: true }), { [CANONICAL]: true })
  })

  it("alias lookup is case-insensitive", () => {
    assert.deepStrictEqual(normalizeConfig({ [ALIAS.toUpperCase()]: true }), { [CANONICAL]: true })
  })

  it("keeps unknown keys untouched", () => {
    assert.deepStrictEqual(normalizeConfig({ "custom-key": 1, default: true }), { "custom-key": 1, default: true })
  })

  it("handles null/undefined/empty input", () => {
    assert.deepStrictEqual(normalizeConfig(null), {})
    assert.deepStrictEqual(normalizeConfig(undefined), {})
    assert.deepStrictEqual(normalizeConfig({}), {})
  })

  it("every alias in ALIAS_MAP resolves to a canonical rule", () => {
    for (const [alias, canonical] of Object.entries(ALIAS_MAP)) {
      assert.ok(Object.hasOwn(normalizeConfig({ [alias]: true }), canonical), `Alias "${alias}" did not normalize to "${canonical}"`)
    }
  })
})

describe("rule-config-editor.js - openRuleConfigEditor", () => {
  it("does nothing when the modal is cancelled", async () => {
    let saved = false
    const utils = createUtils({
      settings: { ...createUtils().settings, save: async () => saved = true },
    })
    await openRuleConfigEditor({ utils, i18n })
    assert.strictEqual(saved, false)
  })

  it("saves minimized RULE_CONFIG and invokes onApply on confirm", async () => {
    const savedCalls = []
    const applied = []
    const utils = createUtils({
      settings: {
        read: async () => ({ markdownlint: { RULE_CONFIG: {} } }),
        save: async (name, payload) => savedCalls.push([name, payload]),
        handle: async () => void 0,
      },
      formDialog: {
        modal: async () => ({ response: 1, data: { ...DEFAULT_VALUES, extends: "" } }),
        refresh: async () => void 0,
      },
    })
    await openRuleConfigEditor({ utils, i18n, onApply: cfg => applied.push(cfg) })

    assert.strictEqual(savedCalls.length, 1)
    assert.strictEqual(savedCalls[0][0], "markdownlint")
    assert.strictEqual(savedCalls[0][1].RULE_CONFIG.extends, null)  // "" converted back to null
    assert.deepStrictEqual(applied, [savedCalls[0][1].RULE_CONFIG])
  })

  it("works without onApply (preferences entry: write toml only)", async () => {
    const savedCalls = []
    const utils = createUtils({
      settings: {
        read: async () => ({ markdownlint: { RULE_CONFIG: {} } }),
        save: async (name, payload) => savedCalls.push([name, payload]),
        handle: async () => void 0,
      },
      formDialog: {
        modal: async () => ({ response: 1, data: { ...DEFAULT_VALUES, extends: "" } }),
        refresh: async () => void 0,
      },
    })
    await assert.doesNotReject(() => openRuleConfigEditor({ utils, i18n }))
    assert.strictEqual(savedCalls.length, 1)
  })

  it("normalizes aliased RULE_CONFIG read from settings before showing the form", async () => {
    let shownData
    const utils = createUtils({
      settings: {
        read: async () => ({ markdownlint: { RULE_CONFIG: { [ALIAS]: false } } }),
        save: async () => void 0,
        handle: async () => void 0,
      },
      formDialog: {
        modal: async (opts) => {
          shownData = opts.data
          return { response: 0, data: {} }
        },
        refresh: async () => void 0,
      },
    })
    await openRuleConfigEditor({ utils, i18n })
    assert.strictEqual(shownData[CANONICAL], false)
    assert.strictEqual(shownData.default, true)
  })

  it("restoreRules deletes RULE_CONFIG, re-reads defaults, and invokes onApply", async () => {
    const applied = []
    let deleted = false
    let modalActions
    const utils = createUtils({
      settings: {
        read: async () => ({ markdownlint: { RULE_CONFIG: { [CANONICAL]: true } } }),
        save: async () => void 0,
        handle: async (name, handler) => {
          const target = {}
          handler(target, { [name]: target })
          deleted = !Object.hasOwn(target, "RULE_CONFIG")
        },
      },
      formDialog: {
        modal: async (opts) => {
          modalActions = opts.actions
          return { response: 0, data: {} }
        },
        refresh: async () => void 0,
      },
    })
    await openRuleConfigEditor({ utils, i18n, onApply: cfg => applied.push(cfg) })
    await modalActions.restoreRules()

    assert.strictEqual(deleted, true)
    assert.strictEqual(applied.length, 1)
    assert.strictEqual(applied[0][CANONICAL], true)
  })
})
