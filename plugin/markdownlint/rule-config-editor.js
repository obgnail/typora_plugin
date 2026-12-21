const { SCHEMA, FIELD_RULES, FIELD_PARSERS } = require("./config-schema.js")
const { DEFAULT_VALUES, ALIAS_MAP } = require("./rule-definitions.js")

const FIXED_NAME = "markdownlint"

// Rule keys may be canonical names or aliases, case-insensitive (later wins on conflict).
// Normalize them all to canonical names upfront to simplify downstream processing.
const normalizeRuleName = (name) => {
  name = /^md\d{3}$/i.test(name) ? name.toUpperCase() : name.toLowerCase()
  return ALIAS_MAP[name] ?? name
}

const normalizeConfig = (config) => {
  return Object.fromEntries(Object.entries(config ?? {}).map(([name, option]) => [normalizeRuleName(name), option]))
}

const openRuleConfigEditor = async ({ utils, i18n, onApply }) => {
  const _t = (key, params) => i18n._t(FIXED_NAME, key, params)

  const readRuleConfig = async () => {
    const settings = await utils.settings.read()
    return normalizeConfig(settings[FIXED_NAME]?.RULE_CONFIG)
  }
  const toFormData = (cfg) => ({
    ...DEFAULT_VALUES,
    ...cfg,
    default: true,  // Force `default` to true
    extends: cfg.extends || "",  // `extends` type is null or string. Text fields do not support null, convert it to an empty string
  })
  const readJSON = ({ value }) => {
    if (!value) return
    value = utils.Package.Path.resolve(value)
    const cnt = utils.Package.FsExtra.readJsonSync(value, { throws: false })
    if (cnt == null) {
      return new Error(`Read JSON file failed: ${value}`)
    }
  }
  const actions = {
    viewRules: () => utils.openUrl("https://github.com/DavidAnson/markdownlint/blob/main/doc/Rules.md"),
    restoreRules: utils.createConsecutiveAction({
      threshold: 3,
      timeWindow: 3000,
      onConfirmed: async () => {
        await utils.settings.handle(FIXED_NAME, pluginSettings => delete pluginSettings.RULE_CONFIG)
        const cfg = await readRuleConfig()
        await onApply?.(cfg)
        utils.notification.show(_t("success.restore"))
        await utils.formDialog.refresh(op => op.data = toFormData(cfg))
      },
    }),
  }

  const { response, data } = await utils.formDialog.modal({
    title: _t("$option.actions.settings"),
    schema: SCHEMA,
    data: toFormData(await readRuleConfig()),
    actions,
    rules: { extends: ["path", readJSON], ...FIELD_RULES },
    parsers: { extends: val => val.trim(), ...FIELD_PARSERS },
  })
  if (response !== 1) return

  if (data.extends === "") {
    data.extends = null  // Convert an empty string back to null
  }
  const cfg = utils.minimize(data, DEFAULT_VALUES)
  await utils.settings.save(FIXED_NAME, { RULE_CONFIG: cfg })
  await onApply?.(cfg)
  utils.notification.show(_t("success.edit"))
}

module.exports = { openRuleConfigEditor, normalizeConfig }
