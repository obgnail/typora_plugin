const { createLinter } = require("./linter.js")
const { openRuleConfigEditor, normalizeConfig } = require("./rule-config-editor.js")

class MarkdownlintPlugin extends BasePlugin {
  TRANSLATIONS = this.i18n.entries(Object.keys(this.i18n.data).filter(e => e.startsWith("MD")))
  ACTIONS = (() => {
    const getDetail = async infos => {
      const attrs = ["lineNumber", "ruleNames", "errorDetail", "errorContext", "errorRange", "fixInfo"]
      const infoList = infos.map(info => this.utils.pick(info, attrs))
      const value = infoList.length === 1 ? infoList[0] : infoList
      const content = JSON.stringify(value, null, "  ")
      await this.utils.formDialog.modal({
        title: this.i18n.t("$option.actions.detailAll"),
        schema: ({ Controls }) => [Controls.Textarea("detail").Rows(14).Readonly(true)],
        data: { detail: content },
      })
    }
    return {
      close: () => this.call(),
      refresh: () => {
        this.linter.check()
        this.utils.notification.show(this.i18n.t("success.refresh"))
      },
      detailAll: () => getDetail(this.linter.getFixInfos()),
      fixAll: () => this.linter.fixAll(),
      detailSingle: idx => getDetail([this.linter.getFixInfo(idx)]),
      fixSingle: idx => this.linter.fixByIndex(idx),
      toggleSourceMode: () => File.toggleSourceMode(),
      settings: () => openRuleConfigEditor({ utils: this.utils, i18n: this.i18n, onApply: this._applyRuleConfig }),
      jumpToLine: line => {
        if (!line) return
        if (!File.editor.sourceView.inSourceMode) File.toggleSourceMode()
        this.utils.scrollSourceView(line)
      },
    }
  })()

  prepare = () => {
    this.config.RULE_CONFIG = normalizeConfig(this.config.RULE_CONFIG)
  }

  style = () => `
#plugin-markdownlint {
  --markdownlint-width: ${this.config.PANEL_WIDTH};
  top: 8%;
  left: calc(100% - var(--markdownlint-width) - 30px);
  width: var(--markdownlint-width);
  z-index: 9993;
}
#plugin-markdownlint::part(content-area) { padding: 8px; }
.plugin-markdownlint-table { --table-max-height: ${this.config.TABLE_MAX_HEIGHT}; --cell-padding-y: 6px; }
#plugin-markdownlint-indicator {
  position: fixed;
  right: ${this.config.BUTTON_RIGHT};
  width: ${this.config.BUTTON_WIDTH};
  height: ${this.config.BUTTON_HEIGHT};
  border-radius: ${this.config.BUTTON_BORDER_RADIUS};
  background-color: ${this.config.BUTTON_PASS_COLOR};
  opacity: ${this.config.BUTTON_OPACITY};
  margin: 7px;
  cursor: pointer;
  transition: background-color 0.1s ease 0s;
  z-index: 9992;
}
#plugin-markdownlint-indicator[lint-check-failed] { background-color: ${this.config.BUTTON_ERROR_COLOR}; }`

  hotkey = () => [
    { hotkey: this.config.HOTKEY, callback: () => this.call() },
    { hotkey: this.config.HOTKEY_FIX_LINT, callback: () => this.ACTIONS.fixAll() },
  ]

  html = () => {
    const icons = { settings: "fa-gear", detailAll: "fa-info-circle", fixAll: "fa-wrench", toggleSourceMode: "fa-code", refresh: "fa-refresh", close: "fa-times" }
    const buttons = this.config.TITLE_BAR_BUTTONS.map(name => `${name}|${icons[name]}|${this.i18n.t(`$option.actions.${name}`)}`).join(";")
    return `
      <fast-window id="plugin-markdownlint" window-title="${this.pluginName}" window-buttons="${buttons}" window-resize="horizontal" hidden>
        <fast-table class="plugin-markdownlint-table"></fast-table>
      </fast-window>
      ${this.config.USE_INDICATOR_BUTTON ? `<div id="plugin-markdownlint-indicator"></div>` : ""}`
  }

  init = () => {
    this.linter = createLinter(
      this.utils,
      () => this.utils.getCurrentFileContent(),
      { onCheck: this._onCheck, onFix: this._onFix, onError: console.error },
    )

    this.entities = {
      panel: document.querySelector("#plugin-markdownlint"),
      table: document.querySelector(".plugin-markdownlint-table"),
      indicator: document.querySelector("#plugin-markdownlint-indicator"),
    }
    this._initTableColumns()
  }

  process = () => {
    const { eventHub } = this.utils
    eventHub.on(eventHub.eventType.fileEdited, this.utils.debounce(this.linter.check, 500))
    eventHub.on(eventHub.eventType.allPluginsHadInjected, () => this.linter.configure(this.config.RULE_CONFIG, this.config.CUSTOM_RULE_FILES))
    eventHub.on(eventHub.eventType.toggleSettingPage, force => {
      if (force) this.entities.panel.toggle(force)
      if (this.entities.indicator) this.utils.toggleInvisible(this.entities.indicator, force)
    })

    const invoke = (act, rowData) => {
      const param = rowData == null ? undefined : (act === "fixSingle" || act === "detailSingle") ? rowData.idx : rowData.line
      this.ACTIONS[act]?.(param)
    }
    this.entities.indicator?.addEventListener("mousedown", ev => {
      if (ev.button === 0) this.call()
      else if (ev.button === 1) invoke(this.config.MIDDLE_CLICK_INDICATOR_ACTION)
      else if (ev.button === 2) invoke(this.config.RIGHT_CLICK_INDICATOR_ACTION)
    })
    this.entities.table.addEventListener("mousedown", ev => {
      ev.preventDefault()
      ev.stopPropagation()
      if (ev.button === 2) invoke(this.config.RIGHT_CLICK_TABLE_ACTION)
    })
    this.entities.panel.addEventListener("btn-click", ev => invoke(ev.detail.action))
    this.entities.table.addEventListener("row-action", ev => invoke(ev.detail.action, ev.detail.rowData))
    this.entities.table.addEventListener("row-click", ev => invoke(this.config.LEFT_CLICK_ROW_ACTION, ev.detail.rowData))
  }

  call = () => {
    this.entities.panel.toggle()
    this.linter.check()
  }

  _applyRuleConfig = (ruleConfig) => {
    this.config.RULE_CONFIG = ruleConfig
    this.linter.configure(ruleConfig, this.config.CUSTOM_RULE_FILES)
  }

  _initTableColumns = () => {
    const [useDetail, useJump, useFix] = ["detailSingle", "jumpToLine", "fixSingle"].map(t => this.config.ROW_OPERATIONS.includes(t))
    const opsRender = (rowData) => {
      const elDetail = useDetail ? `<i class="action-icon fa fa-info-circle" action="detailSingle"></i>` : ""
      const elJump = useJump ? `<i class="action-icon fa fa-crosshairs" action="jumpToLine"></i>` : ""
      const elFix = (useFix && rowData.fixable) ? `<i class="action-icon fa fa-wrench" action="fixSingle"></i>` : ""
      return [elDetail, elJump, elFix].join("")
    }
    const sortKey = { index: "idx", lineNumber: "line", ruleName: "rule", ruleDesc: "desc" }[this.config.RESULT_ORDER_BY] || "line"
    const supportedColumns = {
      idx: { key: "idx", title: this.i18n.t("$option.COLUMNS.idx"), width: "max-content", sortable: true },
      line: { key: "line", title: this.i18n.t("$option.COLUMNS.line"), width: "max-content", sortable: true },
      rule: { key: "rule", title: this.i18n.t("$option.COLUMNS.rule"), width: "max-content", sortable: true },
      desc: { key: "desc", title: this.i18n.t("$option.COLUMNS.desc"), sortable: true },
      ops: { key: "ops", title: this.i18n.t("$option.COLUMNS.ops"), width: "max-content", render: opsRender },
    }
    this.entities.table.setSchema({
      defaultSort: { key: sortKey, direction: "asc" },
      columns: this.config.COLUMNS.map(col => supportedColumns[col]),
    })
  }

  _onCheck = fixInfos => {
    this.entities.indicator?.toggleAttribute("lint-check-failed", !!fixInfos.length)
    if (!this.entities.panel.hidden) {
      this.entities.table.setData(fixInfos.map((item, idx) => {
        const rule = item.ruleNames[0]
        const line = item.lineNumber
        const fixable = !!item.fixInfo
        const desc = (this.config.TRANSLATE && this.TRANSLATIONS[rule]) || item.ruleDescription
        return { idx, rule, line, fixable, desc }
      }))
    }
  }

  _onFix = async content => {
    await this.utils.editCurrentFile(content)
    this.utils.notification.show(this.i18n.t("success.fixAll"))
    this.linter.check()
  }
}

module.exports = {
  plugin: MarkdownlintPlugin,
}
