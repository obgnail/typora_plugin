const i18n = require("../global/core/i18n.js")
const { _t, Switch, Path, Action, UntitledBox, TitledBox } = require("./schema-builders.js")
const { RULES, GROUPS, GROUP_NAMES, RULE_SCHEMA, DEFAULT_VALUES } = require("./rule-definitions.js")

const RULE_DEPENDENCIES = Object.fromEntries(
  Object.entries(RULES).map(([name, { groups }]) => [name, Object.fromEntries(groups.map(g => [g, true]))]),
)

const ruleName = (name) => `${name} - ${_t(name)}`

const FIELD_RULES = {}
const FIELD_PARSERS = {}

const unconfigurableRule = (name) => ({
  key: name,
  type: "switch",
  label: ruleName(name),
  dependencies: RULE_DEPENDENCIES[name],
})
const configurableRule = (name, fieldFns) => {
  const fields = fieldFns.map(fn => {
    const { rules, parser, ...field } = fn(name)
    if (rules != null) FIELD_RULES[field.key] = rules
    if (parser != null) FIELD_PARSERS[field.key] = parser
    return field
  })
  return {
    key: name,
    type: "composite",
    label: ruleName(name),
    defaultValues: DEFAULT_VALUES[name],
    dependencies: RULE_DEPENDENCIES[name],
    subSchema: [UntitledBox(...fields)],
  }
}

const globalConfigs = [
  Switch("default", { disabled: true }),
  Path("extends", { pick: "file" }),
]

const specificRules = Object.entries(RULE_SCHEMA).map(([name, fields]) => fields == null ? unconfigurableRule(name) : configurableRule(name, fields))

const ruleGroups = GROUP_NAMES.map(group => Switch(group, { explain: GROUPS[group].join("、") }))

const actions = [
  Action("viewRules", _t("tooltip.viewMarkdownlintRules")),
  Action("restoreRules", i18n.t("settings", "$label.restoreSettings")),
]

const SCHEMA = [
  UntitledBox(...globalConfigs),
  TitledBox(_t("title.specificRules"), ...specificRules),
  TitledBox(_t("title.ruleGroups"), ...ruleGroups),
  UntitledBox(...actions),
]

module.exports = { SCHEMA, FIELD_RULES, FIELD_PARSERS }
