module.exports = ({ utils, i18n }) => {
  const lowVersionTooltip = () => i18n._t("settings", "$tooltip.lowVersion")
  const disableSwitch = (ctx, reason) => {
    ctx.field.Disabled(true).Tooltip(reason)
    ctx.setData(ctx.field.key, false)  // A presentation layer lie
  }
  const disableSwitchIf = (cond, reason) => (ctx) => {
    const disabled = (typeof cond === "function") ? cond() : cond
    if (disabled) disableSwitch(ctx, reason ?? lowVersionTooltip())
  }

  const readVersion = () => {
    try {
      return require("../VERSION.json").tag_name
    } catch (e) {
      console.error(e)
      return "Unknown"
    }
  }

  const shellOptions = () => {
    const { RAW_SHELL_REGISTRY } = require("../commander/engine.js")
    return Object.fromEntries(Object.entries(RAW_SHELL_REGISTRY).map(([id, shell]) => [id, shell.label]))
  }

  const menuKeyOptions = () => {
    const toOption = item => {
      const key = item.dataset.key
      if (!key) return
      const hint = item.classList.contains("menu-style-btn")
        ? item.getAttribute("ty-hint")?.split("\t")[0]
        : item.querySelector(`[data-lg="Menu"]`)?.textContent.trim()
      return [key, hint || key]
    }
    const allItems = document.querySelectorAll(".context-menu:not(.ext-context-menu) [data-key]")
    return Object.fromEntries([...allItems].map(toOption).filter(Boolean))
  }

  const pluginListOptions = () => {
    const all = Object.fromEntries(
      Object.entries(utils.getAllSettings()).map(([name, p]) => [name, p.NAME || i18n._t(name, "pluginName")]),
    )
    all["---"] = "--- DIVIDER ---"
    return all
  }
  const toToolObj = arr => Object.fromEntries(arr.map(t => [t.name, t.hint || t.name]))

  return {
    global: {
      pluginVersion: (ctx) => {
        if (!ctx.getData(ctx.field.key)) ctx.setData(ctx.field.key, readVersion())
      },
    },
    window_tab: {
      LAST_TAB_CLOSE_ACTION: (ctx) => {
        if (!utils.isBetaVersion) return
        const invalidOption = "blankPage"
        ctx.field.DisabledOptions([invalidOption])
        if (ctx.getData(ctx.field.key) === invalidOption) {
          ctx.setData(ctx.field.key, "reconfirm")
        }
      },
    },
    commander: {
      DEFAULT_SHELL: (ctx) => ctx.field.Options(shellOptions()),
      BUILTIN: { $sub: { shell: (ctx) => ctx.field.Options(shellOptions()) } },
    },
    read_only: {
      REMAIN_AVAILABLE_MENU_KEY: (ctx) => ctx.field.Options(menuKeyOptions()),
    },
    fence_enhance: {
      ENABLE_INDENT: disableSwitchIf(() => utils.isBetaVersion),
      PRELOAD_ALL_FENCES: disableSwitchIf(() => !Object.hasOwn(File, "loadFile")),
    },
    blur: {
      ENABLE: disableSwitchIf(() => !utils.supportHasSelector),
    },
    export_enhance: {
      ENABLE: disableSwitchIf(() => !utils.exportHelper.isAsync),
    },
    text_stylize: {
      TOOLS: (ctx) => ctx.field.Options({ ...ctx.field.options, ...toToolObj(ctx.getData("CUSTOM_TOOLS")) }),
      ACTION_HOTKEYS: {
        $sub: (parentCtx) => ({
          action: (ctx) => ctx.field.Options({ ...ctx.field.options, ...toToolObj(parentCtx.getData("CUSTOM_TOOLS")) }),
        }),
      },
    },
    html_editor: {
      ENABLE: disableSwitchIf(() => !Object.hasOwn(File, "readContentFrom")),
    },
    sidebar_enhance: {
      DISPLAY_NON_MARKDOWN_FILES: disableSwitchIf(() => !File.SupportedFiles),
      OUTLINE_FOLD_STATE: (ctx) => {
        const unsupported = !Object.hasOwn(File.option, "canCollapseOutlinePanel")
        const disabled = !File.option.canCollapseOutlinePanel
        if (unsupported || disabled) {
          const reason = unsupported
            ? lowVersionTooltip()
            : { action: "togglePreferencePanel", icon: "fa fa-gear", text: i18n._t("sidebar_enhance", "$tooltip.canCollapseOutlinePanel") }
          ctx.field.Tooltip(reason)
        }
      },
    },
    right_click_menu: {
      MENUS: { $sub: { LIST: (ctx) => ctx.field.Options(pluginListOptions()) } },
      SHOW_PLUGIN_HOTKEY: disableSwitchIf(() => !document.querySelector(".ty-menu-shortcut")),
    },
    markdownlint: {
      RULE_CONFIG: {
        type: "replace",
        with: (ctx) => utils.getPlugin("markdownlint")
          ? ctx.dsl.Group([ctx.dsl.Controls.Action("invokeMarkdownlintSettings").Label(i18n._t("markdownlint", "$label.invokeMarkdownlintSettings")).Tooltip(ctx.box.tooltip)])
          : null,
      },
    },
  }
}
