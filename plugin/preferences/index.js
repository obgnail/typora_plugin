class PreferencesPlugin extends BasePlugin {
  searcher = getSearcher({ utils: this.utils, i18n: this.i18n, getSchema: s => this._getSchema(s) })
  menuStorage = this.utils.getStorage(`${this.fixedName}.menu`)
  applyOptions = buildApplyOptions(this.config.FORM_RENDERING_HOOK, this.utils)

  hotkey = () => [{ hotkey: this.config.HOTKEY, callback: this.call }]

  style = () => true

  html = () =>
    `<div class="plugin-preferences-mask plugin-common-hidden">
      <div class="plugin-preferences-dialog">
        <div class="plugin-preferences-content">
          <div class="plugin-preferences-left">
            <div id="plugin-preferences-search"><input type="text" placeholder="${this.i18n.t("search")}"><div class="search-count"></div><i class="ion-close-round clear-btn"></i></div>
            <div class="plugin-preferences-menu"></div>
          </div>
          <div class="plugin-preferences-right">
            <div class="plugin-preferences-header">
              <div class="plugin-preferences-title"></div>
              <div class="plugin-preferences-close ion-close-round"></div>
            </div>
            <div class="plugin-preferences-main">
              <fast-form class="plugin-preferences-form"></fast-form>
            </div>
          </div>
        </div>
      </div>
    </div>`

  init = () => {
    this.entities = {
      mask: document.querySelector(".plugin-preferences-mask"),
      dialog: document.querySelector(".plugin-preferences-dialog"),
      menu: document.querySelector(".plugin-preferences-menu"),
      title: document.querySelector(".plugin-preferences-title"),
      form: document.querySelector(".plugin-preferences-form"),
      main: document.querySelector(".plugin-preferences-main"),
      searchInput: document.querySelector("#plugin-preferences-search input"),
      searchClear: document.querySelector("#plugin-preferences-search .clear-btn"),
      searchCount: document.querySelector("#plugin-preferences-search .search-count"),
      close: document.querySelector(".plugin-preferences-close"),
    }
    this.RULES = require("./rules.js")
    this.WATCHERS = require("./watchers.js")(this)
    this.ACTIONS = require("./actions.js")(this)
    this.RESOLVERS = require("./resolvers.js")(this)
    this.SCHEMAS = require("./schemas.js")(this.entities.form.dsl, this.i18n.allData)
    this.META = { $isBetaTypora: () => this.utils.isBetaVersion }
  }

  process = () => {
    this.utils.eventHub.on(this.utils.eventHub.eventType.allPluginsHadInjected, () => {
      const allSettings = this.utils.getAllSettings()
      this.entities.menu.innerHTML = [...new Set(["global", ...Object.keys(allSettings)])]
        .filter(name => this._hasSchema(name))
        .map(name => ({ name, enabled: this._isEnabled(name, allSettings[name]) }))
        .sort((a, b) => Number(b.enabled) - Number(a.enabled))
        .map(({ name, enabled }) => this.searcher.menuItemHTML(name, this._getPluginName(name), enabled))
        .join("")
    })

    this.entities.close.addEventListener("click", () => this.close())
    this.entities.menu.addEventListener("click", async ev => {
      const item = ev.target.closest(this.searcher.SELECTOR.ITEM)
      if (!item) return
      const chip = ev.target.closest(this.searcher.SELECTOR.CHIP)
      await this.navigateTo(item.dataset.plugin, chip?.dataset.key)
    })
    this.entities.form.addEventListener("form-crud", async ev => {
      const { key, value } = ev.detail
      const { fixedName, settings } = await this.getCurrent()
      this.utils.nestedPropertyHelpers.set(settings, key, value)
      await this.utils.settings.handle(fixedName, (_, allSettings) => allSettings[fixedName] = settings)
      this._syncMenuItem(fixedName, settings)
      this._setDialogState(true)
    })

    this.utils.createSmartInputHandler(this.entities.searchInput, query => {
      this.applySearch(query)
      this._scrollMenuIntoView()
    })
    this.entities.searchClear.addEventListener("click", () => {
      this.clearSearch()
      this._scrollMenuIntoView()
      this.entities.searchInput.focus()
    })
  }

  call = async () => {
    if (this.utils.isShown(this.entities.mask)) {
      this.close()
    } else {
      await this.open()
    }
  }

  open = async (fixedName, revealKey) => {
    document.activeElement.blur()
    this.utils.show(this.entities.mask)
    this.clearSearch()
    await this.navigateTo(fixedName ?? this.menuStorage.get(), revealKey)
    requestAnimationFrame(() => this._scrollMenuIntoView())
  }

  close = () => {
    if (!this.utils.isShown(this.entities.mask)) return
    this.clearSearch()
    this.utils.hide(this.entities.mask)
    if (this._hasDialogChanged()) {
      this._setDialogState(false)
      this.utils.notification.show(this.i18n.t("takesEffectAfterRestart"))
    }
  }

  navigateTo = async (plugin, key) => {
    plugin = this._normalizeFixedName(plugin)
    if (plugin === this._getCurrentPlugin()) {
      this._syncFormView(plugin, key)
      return true
    }
    return this._showPlugin(plugin, key)
  }

  clearSearch = () => {
    this.entities.searchInput.value = ""
    this.applySearch("")
  }

  applySearch = (query) => {
    this.searcher.applyToMenu(query, this.entities.menu, this.entities.searchCount)
    return this._applyQueryToForm(this._getCurrentPlugin(), query)
  }

  getCurrent = async () => {
    const fixedName = this._getCurrentPlugin()
    const settings = await this._getSettings(fixedName)
    return { fixedName, settings }
  }

  rerender = async (renewFn) => {
    const fixedName = this._getCurrentPlugin()
    await renewFn(fixedName)
    await this._showPlugin(fixedName)
    this._setDialogState(true)
  }

  _showPlugin = async (fixedName, key) => {
    const options = await this._getFormOptions(fixedName)
    if (!options) return false

    this.entities.form.dataset.plugin = fixedName
    this.entities.form.render(options)
    this.entities.title.textContent = this._getPluginName(fixedName)
    this.entities.menu.querySelectorAll(this.searcher.SELECTOR.ITEM).forEach(e => e.classList.toggle("active", e.dataset.plugin === fixedName))
    this.menuStorage.set(fixedName)
    this._syncFormView(fixedName, key)
    return true
  }

  _syncFormView = (fixedName, key) => {
    const revealed = this._applyQueryToForm(fixedName, this.entities.searchInput.value.trim())
    if (key) {
      this._revealFields(key)
    } else if (revealed === 0) {
      this._scrollMainToTop()
    }
  }

  _applyQueryToForm = (fixedName, query) => {
    this.entities.form.getApi("highlight")?.highlight(query)
    return this._revealFields(...this.searcher.keysOf(fixedName, query))
  }

  _revealFields = (...keys) => {
    $(this.entities.main).stop()
    return this.entities.form.getApi("reveal")?.reveal(keys) ?? 0
  }

  _getFormOptions = async (fixedName) => {
    const schema = this._getSchema(fixedName)
    if (!schema) return

    return this.applyOptions({
      schema,
      data: await this._getSettings(fixedName),
      actions: this.ACTIONS,
      meta: this.META,
      resolvers: this.RESOLVERS[fixedName],
      rules: this.RULES[fixedName] ?? {},
      watchers: this.WATCHERS[fixedName] ?? {},
      controlOptions: { object: { format: this.config.OBJECT_SETTINGS_FORMAT }, path: { baseDirs: { $pluginDir: this.utils.getDirname() } } },
      collapsibleBox: this.config.COLLAPSIBLE_BOX,
      fieldDependencyUnmetAction: "readonly",
      boxDependencyUnmetAction: "readonly",
      historyEnabled: true,
    }, fixedName)
  }

  _normalizeFixedName = (fixedName) => {
    if (this._hasSchema(fixedName)) return fixedName
    if (fixedName) console.warn(`Unknown plugin "${fixedName}", fallback to "global"`)
    return "global"
  }

  _getPluginName = (fixedName) => this.utils.getPlugin(fixedName)?.pluginName ?? this.i18n._t(fixedName, "pluginName")

  _getSettings = async (fixedName) => {
    const settings = await this.utils.settings.read()
    return settings[fixedName] ?? {}
  }

  _hasSchema = (fixedName) => Object.hasOwn(this.SCHEMAS, fixedName)
  _getSchema = (fixedName) => this.SCHEMAS[fixedName]
  _isEnabled = (fixedName, settings) => fixedName === "global" || Boolean(settings?.ENABLE)
  _syncMenuItem = (fixedName, settings) => this.entities.menu.querySelector(`${this.searcher.SELECTOR.ITEM}[data-plugin="${fixedName}"]`)?.classList.toggle("disabled", !this._isEnabled(fixedName, settings))
  _setDialogState = (changed = true) => this.entities.dialog.toggleAttribute("has-changed", changed)
  _hasDialogChanged = () => this.entities.dialog.hasAttribute("has-changed")
  _getCurrentPlugin = () => this.entities.form.dataset.plugin
  _scrollMainToTop = () => $(this.entities.main).animate({ scrollTop: 0 }, 300)
  _scrollMenuIntoView = (block = "center") => this.entities.menu.querySelector(`${this.searcher.SELECTOR.ITEM}.active`)?.scrollIntoView({ block })
}

function getSearcher({ utils, i18n, getSchema }) {
  const SELECTOR = {
    ITEM: ".plugin-preferences-menu-item",
    LABEL: ".plugin-preferences-menu-item-label",
    TAG: ".plugin-preferences-menu-item-tag",
    CHIPS: ".plugin-preferences-menu-item-chips",
    CHIP: ".plugin-preferences-menu-item-chip",
    FIXEDNAME: ".plugin-preferences-menu-item-fixedname",
  }
  const UNSEARCHABLE_TYPES = new Set(["action", "static", "hint", "divider"])
  const MATCHERS = {
    BOX: [box => box.title],
    FIELD: [field => field.key, field => field.label, field => field.explain],
  }

  const escapeRegExp = str => str.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")

  const menuItemHTML = (fixedName, displayName, enabled) =>
    `<div class="${SELECTOR.ITEM.slice(1)}${enabled ? "" : " disabled"}" data-plugin="${fixedName}">
      <div class="${SELECTOR.LABEL.slice(1)}">${utils.escape(displayName)}</div>
      <div class="${SELECTOR.TAG.slice(1)}">${utils.escape(i18n.t("disabled"))}</div>
      <div class="${SELECTOR.FIXEDNAME.slice(1)}"></div>
      <div class="${SELECTOR.CHIPS.slice(1)}"></div>
    </div>`

  const match = ({ fixedName, name, query }) => {
    query = query.trim().toLowerCase()
    if (!query) return { nameHit: false, fixedNameHit: false, matchedKeys: [] }

    const isHit = cnt => typeof cnt === "string" && cnt.toLowerCase().includes(query)
    const matchedKeys = (getSchema(fixedName) ?? []).flatMap(box => {
      const boxHit = MATCHERS.BOX.some(get => isHit(get(box)))
      return (box.fields ?? [])
        .filter(field => field.key && !UNSEARCHABLE_TYPES.has(field.type) && (boxHit || MATCHERS.FIELD.some(get => isHit(get(field)))))
        .map(field => field.key)
    })
    return { nameHit: isHit(name), fixedNameHit: isHit(fixedName), matchedKeys: [...new Set(matchedKeys)] }
  }

  const markEl = (text) => Object.assign(document.createElement("span"), { className: "plugin-preferences-highlight", textContent: text })
  const textNodes = (text, regex) => regex ? text.split(regex).map((part, i) => i % 2 ? markEl(part) : part) : [text]
  const chipEls = (keys, regex) => keys.map(key => {
    const el = document.createElement("div")
    el.className = SELECTOR.CHIP.slice(1)
    el.dataset.key = key
    el.replaceChildren(...textNodes(key, regex))
    return el
  })

  const applyToItem = (itemEl, query, regex) => {
    const labelEl = itemEl.querySelector(SELECTOR.LABEL)
    const chipsEl = itemEl.querySelector(SELECTOR.CHIPS)
    const fixedNameEl = itemEl.querySelector(SELECTOR.FIXEDNAME)
    if (!labelEl || !chipsEl || !fixedNameEl) return false

    const name = labelEl.textContent
    const fixedName = itemEl.dataset.plugin
    const { nameHit, fixedNameHit, matchedKeys } = match({ fixedName, name, query })
    const hit = !query || nameHit || fixedNameHit || matchedKeys.length

    utils.toggleInvisible(itemEl, !hit)
    labelEl.replaceChildren(...textNodes(name, nameHit ? regex : null))
    fixedNameEl.replaceChildren(...(fixedNameHit ? textNodes(fixedName, regex) : []))
    chipsEl.replaceChildren(...chipEls(matchedKeys, regex))
    return hit
  }

  const applyToMenu = (query, menuEl, countEl) => {
    query = query.trim().toLowerCase()
    const regex = query ? new RegExp(`(${escapeRegExp(query)})`, "gi") : null
    let matched = 0
    menuEl.querySelectorAll(SELECTOR.ITEM).forEach(itemEl => {
      if (applyToItem(itemEl, query, regex)) matched++
    })
    countEl.textContent = query ? matched : ""
  }

  const keysOf = (fixedName, query) => match({ fixedName, query }).matchedKeys

  return { menuItemHTML, applyToMenu, keysOf, SELECTOR }
}

const buildApplyOptions = (raw, { safeEval, identity }) => {
  if (!raw || !raw.trim()) return identity

  let hook
  try {
    hook = safeEval(raw)
  } catch (e) {
    console.error(`Failed to parse FORM_RENDERING_HOOK:`, e)
    return identity
  }
  if (typeof hook !== "function") {
    console.warn(`FORM_RENDERING_HOOK is not a function, ignored`)
    return identity
  }

  return (options, fixedName) => {
    try {
      const result = hook(options, fixedName)
      if (result && typeof result === "object" && result.schema) return result
      console.warn(`FORM_RENDERING_HOOK returned invalid options for "${fixedName}", using original`)
    } catch (e) {
      console.error(`FORM_RENDERING_HOOK threw for "${fixedName}":`, e)
    }
    return options
  }
}

module.exports = {
  plugin: PreferencesPlugin,
}
