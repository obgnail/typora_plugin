const buildProviders = require("./providers.js")
const { MATCHERS, MATCH_FIELDS } = require("./matchers.js")

const sameItem = (a, b) => a != null && b != null && a.group === b.group && a.title === b.title && a.subtitle === b.subtitle

class State {
  listeners = new Set()

  input = ""
  items = []
  active = null
  loading = false
  sessionId = 0

  subscribe(listener) {
    this.listeners.add(listener)
    return () => this.listeners.delete(listener)
  }

  _emit(patch) {
    const prev = { ...this, activeIndex: this.activeIndex }
    Object.assign(this, patch)
    this.listeners.forEach(listener => listener(this, prev))
  }

  get activeIndex() {
    return this.items.indexOf(this.active)
  }

  next(input) {
    this._emit({ input, loading: true, sessionId: this.sessionId + 1 })
    const id = this.sessionId
    return { stale: () => this.sessionId !== id }
  }

  commit(items) {
    const active = items.find(item => sameItem(item, this.active)) ?? items[0] ?? null
    this._emit({ items, active, loading: false })
  }

  discard() {
    this._emit({ items: [], active: null, loading: false })
  }

  move(step) {
    if (this.items.length === 0) return
    const idx = this.activeIndex === -1 ? (step > 0 ? 0 : -1) : (this.activeIndex + step) % this.items.length
    this._emit({ active: this.items.at(idx) })
  }

  selectAt(idx) {
    const active = this.items.at(idx)
    if (active) this._emit({ active })
  }

  reset() {
    this._emit({ input: "", items: [], active: null, loading: false, sessionId: this.sessionId + 1 })
  }
}

const PREVIEW_MODE = { ALWAYS: "always", NAVIGATE: "navigate", NEVER: "never" }
const ESCAPE_MODE = { CLOSE: "close", CLEAR_FIRST: "clear_first" }

class Service {
  providers = []

  constructor(providers, options = {}) {
    this.setMatcher(options.matcher || MATCHERS.plain)
    this.registerProviders(...providers)
  }

  setMatcher(matcher) {
    this.matcher = matcher
  }

  registerProviders(...providers) {
    this.providers.push(...providers)
    this.patterns = this.providers
      .map(p => p.prefix)
      .filter(Boolean)
      .sort((p1, p2) => p2.length - p1.length)
      .map(p => ({ prefix: p, pattern: new RegExp(`^${p.replace(/\W/g, "\\$&")}${/\w$/.test(p) ? "\\b" : ""}`) }))
  }

  async fetchItems(input) {
    const { prefix, query, keywords } = this._resolveInput(input)
    const activeProviders = this.providers.filter(p => p.prefix === prefix)
    const results = await Promise.allSettled(activeProviders.map(p => p.fetch(query, keywords)))
    return activeProviders.flatMap((provider, idx) => {
      const result = results[idx]
      if (result.status === "rejected") {
        console.error(`[Command Palette] Provider "${provider.name}" failed:`, result.reason)
        return []
      }
      const items = provider.dynamic || keywords.length === 0 ? result.value : this._match(result.value, keywords)
      return items.map(item => ({ ...item, group: provider.name }))
    })
  }

  _resolveInput(input) {
    const raw = input.trim()
    for (const { prefix, pattern } of this.patterns) {
      const matched = pattern.exec(raw)
      if (matched) {
        const query = raw.slice(matched[0].length).trim()
        return { prefix, query, keywords: this._parseKeywords(query) }
      }
    }
    return { prefix: "", query: raw, keywords: this._parseKeywords(raw) }
  }

  _parseKeywords(query) {
    return [...new Set(query.toLowerCase().split(/\s+/).filter(Boolean))]
  }

  _match(items, keywords) {
    return items
      .map(item => ({ item, result: this.matcher(item, keywords) }))
      .filter(entry => entry.result !== null)
      .sort((entry1, entry2) => entry2.result.score - entry1.result.score)
      .map(entry => ({ ...entry.item, matches: entry.result.matches }))
  }
}

const mergeRanges = (ranges) => {
  const merged = []
  for (const [start, end] of ranges.toSorted((a, b) => a[0] - b[0])) {
    const last = merged.at(-1)
    if (last && start <= last[1]) last[1] = Math.max(last[1], end)
    else merged.push([start, end])
  }
  return merged
}

class View {
  constructor(utils, viewEl, fields) {
    this.utils = utils
    this.viewEl = viewEl
    this.fields = fields
  }

  render(state, prevState) {
    const activeIndex = state.activeIndex
    if (prevState && prevState.items === state.items && prevState.loading === state.loading) {
      const prevIndex = prevState.activeIndex
      if (prevIndex !== activeIndex) {
        this._updateActive(prevIndex, activeIndex)
      }
      return
    }
    if (state.items.length === 0) {
      const text = state.loading ? "Searching..." : "No matching results"
      this.viewEl.innerHTML = `<div class="plugin-command-palette-empty">${text}</div>`
      return
    }

    const showGroups = new Set(state.items.map(item => item.group)).size > 1
    let lastGroup = null
    this.viewEl.innerHTML = state.items.map((item, idx) => {
      const header = (showGroups && item.group && item.group !== lastGroup)
        ? `<div class="plugin-command-palette-group">${this.utils.escape(item.group)}</div>`
        : ""
      lastGroup = item.group
      return header + this._renderItem(item, idx, idx === activeIndex)
    }).join("")

    this.viewEl.querySelector(".active")?.scrollIntoView({ block: "nearest" })
  }

  _highlight(text, ranges) {
    text = String(text ?? "")
    if (!ranges?.length) return this.utils.escape(text)
    let html = "", last = 0
    for (const [start, end] of mergeRanges(ranges)) {
      html += this.utils.escape(text.slice(last, start))
      html += `<b>${this.utils.escape(text.slice(start, end))}</b>`
      last = end
    }
    return html + this.utils.escape(text.slice(last))
  }

  _renderItem(item, idx, isActive) {
    const fields = this.fields.map(f => item[f] ? `<div class="plugin-command-palette-item-${f}">${this._highlight(item[f], item.matches?.[f])}</div>` : "")
    return `<div class="plugin-command-palette-item${isActive ? " active" : ""}" data-index="${idx}">${fields.join("")}</div>`
  }

  _updateActive(prevIndex, nextIndex) {
    const items = this.viewEl.querySelectorAll(".plugin-command-palette-item")
    items[prevIndex]?.classList.remove("active")
    const nextEl = items[nextIndex]
    nextEl?.classList.add("active")
    nextEl?.scrollIntoView({ block: "nearest" })
  }
}

const getSessionContext = (utils) => {
  const selection = utils.getSelectionManager()
  let anchor
  return {
    capture: () => {
      selection.save()
      anchor = utils.getAnchorNode()
    },
    restore: () => {
      selection.restore()
      if (anchor?.length) utils.scrollTo(anchor[0])
    },
    getAnchor: () => anchor,
  }
}

class CommandPalettePlugin extends BasePlugin {
  hotkey = () => [{ hotkey: this.config.HOTKEY, callback: this.call }]

  html = () =>
    `<div class="plugin-command-palette-overlay plugin-common-hidden">
      <div class="plugin-command-palette-panel">
        <input id="plugin-command-palette-input" type="text" placeholder="Type ? to see available commands">
        <div class="plugin-command-palette-results"></div>
      </div>
    </div>`

  style = () => true

  init = () => {
    this.entities = {
      overlay: document.querySelector(".plugin-command-palette-overlay"),
      input: document.querySelector("#plugin-command-palette-input"),
      results: document.querySelector(".plugin-command-palette-results"),
    }

    this.sessionContext = getSessionContext(this.utils)
    const providers = buildProviders(this.utils, {
      getProviders: () => providers,
      getAnchor: () => this.sessionContext.getAnchor(),
      applyQuery: input => this.applyQuery(input),
    })
    this.service = new Service(providers, { matcher: MATCHERS[this.config.MATCH_STRATEGY] ?? MATCHERS.plain })
    this.state = new State()
    this.view = new View(this.utils, this.entities.results, Object.keys(MATCH_FIELDS))
    this.state.subscribe((state, prevState) => this.view.render(state, prevState))
  }

  process = () => {
    this.inputHandler = this.utils.createSmartInputHandler(
      this.entities.input,
      val => this._search(val),
      { debounceDelay: this.config.DEBOUNCE_INTERVAL },
    )

    this.entities.input.addEventListener("keydown", ev => {
      if (this.inputHandler.isComposing()) return
      if (ev.key === "Escape" || (ev.key === "Backspace" && this.config.BACKSPACE_TO_HIDE && !this.entities.input.value)) {
        ev.preventDefault()
        return this._escape()
      }
      if (ev.key === "ArrowDown" || ev.key === "ArrowUp") {
        ev.preventDefault()
        return this._navigate(ev.key === "ArrowDown" ? 1 : -1)
      }
      if (ev.key === "Enter") {
        ev.stopPropagation()
        ev.preventDefault()
        return this.submit()
      }
    })

    this.entities.results.addEventListener("click", ev => {
      const itemEl = ev.target.closest(".plugin-command-palette-item")
      if (!itemEl) return
      ev.stopPropagation()
      ev.preventDefault()
      this.state.selectAt(parseInt(itemEl.dataset.index, 10))
      this._execute()
    })

    this.entities.overlay.addEventListener("click", ev => {
      if (!ev.target.closest(".plugin-command-palette-panel")) this.cancel()
    })
  }

  call = async () => this.utils.isShown(this.entities.overlay) ? this.cancel() : await this.show()

  show = async (input) => {
    this.sessionContext.capture()
    this.utils.show(this.entities.overlay)
    return this.applyQuery(input ?? ((this.config.RESTORE_LAST_QUERY && this.entities.input.value) || this.config.DEFAULT_INPUT))
  }

  cancel = () => {
    this.sessionContext.restore()
    this._close()
  }

  submit = async () => {
    if (await this._trySync()) await this._execute()
  }

  applyQuery = async (query) => {
    this.entities.input.value = query
    this.entities.input.focus()
    return this._search(query)
  }

  registerProviders = (...providers) => this.service.registerProviders(...providers)

  _search = async (input) => {
    const session = this.state.next(input)
    try {
      const items = await this.service.fetchItems(input)
      if (session.stale()) return false
      this.state.commit(items)
      if (this.config.PREVIEW_MODE === PREVIEW_MODE.ALWAYS) this._preview()
      return true
    } catch (err) {
      console.error("[Command Palette] Fetch Error:", err)
      if (!session.stale()) this.state.discard()
      return false
    }
  }

  _isStale = () => this.state.input !== this.entities.input.value || this.state.loading

  _trySync = async () => {
    while (this._isStale()) {
      if (await this._search(this.entities.input.value) === false) return false
    }
    return true
  }

  _execute = async () => {
    const state = this.state
    if (!state.active?.action) return
    if (await state.active.action(state) !== false) this._close()
  }

  _preview = () => {
    this.state.active?.preview?.(this.state)
    this.entities.input.focus()
  }

  _escape = () => {
    const canClear = this.config.ESCAPE_MODE === ESCAPE_MODE.CLEAR_FIRST && this.entities.input.value
    if (canClear) this.applyQuery("")
    else this.cancel()
  }

  _navigate = (step) => {
    this.state.move(step)
    if (this.config.PREVIEW_MODE !== PREVIEW_MODE.NEVER) this._preview()
  }

  _close = () => {
    this.utils.hide(this.entities.overlay)
    this.entities.input.value = this.config.RESTORE_LAST_QUERY ? this.state.input : ""
    this.state.reset()
  }
}

module.exports = {
  plugin: CommandPalettePlugin,
}
