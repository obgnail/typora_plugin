const FileContext = require("./file_context")
const Searcher = require("./searcher")
const Highlighter = require("./highlighter")
const { ExplainPresenter, getGrammarModal } = require("./presenters")

const h = (tag, attrs = {}, ...children) => {
  const el = document.createElement(tag)
  for (const [key, val] of Object.entries(attrs)) {
    if (key.startsWith("data-")) {
      el.dataset[key.slice(5)] = val
    } else {
      el[key] = val
    }
  }
  if (children.length) {
    el.append(...children)
  }
  return el
}

class SearchExecutor {
  constructor({ config, utils, searcher }) {
    this.config = config
    this.utils = utils
    this.searcher = searcher
    this.taskRunner = this.utils.getSingleTaskRunner()
    this.ignoredFolders = new Set(this.config.IGNORE_FOLDERS.map(name => name.toLowerCase()))
    this.allowedExtensions = new Set(this.config.ALLOW_EXT.map(ext => {
      const prefix = (ext !== "" && !ext.startsWith(".")) ? "." : ""
      return prefix + ext.toLowerCase()
    }))
  }

  abort = () => this.taskRunner.abort()

  execute = async (ast, rootPath, handlers) => {
    const { onEmpty, onStart, onItem, onSuccess, onError } = handlers
    const { MAX_SIZE, MAX_DEPTH, MAX_ENTITIES, TIMEOUT, TRAVERSE_STRATEGY, CONCURRENCY_LIMIT, FOLLOW_SYMBOLIC_LINKS } = this.config

    this.abort()
    if (!ast) {
      onEmpty?.()
      return
    }

    await this.taskRunner.run(async signal => {
      try {
        onStart?.()

        const { extname } = this.utils.Package.Path
        const verifyExt = name => this.allowedExtensions.has(extname(name).toLowerCase())

        const matcher = this.searcher.compile(this.searcher.optimize(ast))
        await this.utils.walkDir({
          dir: rootPath,
          fileFilter: MAX_SIZE < 0 ? verifyExt : (name, path, stat) => stat.size < MAX_SIZE && verifyExt(name),
          dirFilter: name => !this.ignoredFolders.has(name.toLowerCase()),
          fileParamsGetter: (path, file, dir, stats) => new FileContext(path, file, dir, stats),
          onFile: async fileCtx => (await matcher(fileCtx)) && onItem?.(fileCtx, signal),
          signal: TIMEOUT > 0 ? AbortSignal.any([signal, AbortSignal.timeout(TIMEOUT)]) : signal,
          semaphore: CONCURRENCY_LIMIT,
          maxEntities: MAX_ENTITIES,
          maxDepth: MAX_DEPTH,
          strategy: TRAVERSE_STRATEGY,
          followSymlinks: FOLLOW_SYMBOLIC_LINKS,
        })
        if (!signal.aborted) onSuccess?.()
      } catch (err) {
        if (!signal.aborted) onError?.(err)
      }
    })
  }
}

class SearchStateMachine {
  state = "idle"
  transitions = {
    idle: ["searching"],
    searching: ["done", "error", "aborted"],
    done: ["idle", "searching"],
    error: ["idle", "searching"],
    aborted: ["idle", "searching"],
  }

  constructor(hooks = {}) {
    this.hooks = hooks
  }

  dispatch = (nextState) => {
    if (this.state === nextState) return false
    if (!this.transitions[this.state].includes(nextState)) return false

    const prevState = this.state
    this.state = nextState
    this.hooks.onStateChange?.(nextState, prevState)
    const hookName = `onEnter${nextState.charAt(0).toUpperCase() + nextState.slice(1)}`
    this.hooks[hookName]?.(prevState)
    return true
  }

  start = () => this.dispatch("searching")
  success = () => this.dispatch("done")
  fail = () => this.dispatch("error")
  cancel = () => this.dispatch("aborted")
  reset = () => this.dispatch("idle")

  isSearching = () => this.state === "searching"
}

const FILE_META_FORMATTERS = {
  size: (fileCtx) => {
    const bytes = fileCtx.stats.size
    if (bytes < 1024) return `${bytes} B`
    return bytes < 1048576 ? `${(bytes / 1024).toFixed(1)} KB` : `${(bytes / 1048576).toFixed(1)} MB`
  },
  ext: (fileCtx, utils) => utils.Package.Path.extname(fileCtx.file),
  mtime: (fileCtx, utils) => utils.dateTimeFormat(fileCtx.stats.mtime, "yy/MM/dd"),
  atime: (fileCtx, utils) => utils.dateTimeFormat(fileCtx.stats.atime, "yy/MM/dd"),
  birthtime: (fileCtx, utils) => utils.dateTimeFormat(fileCtx.stats.birthtime, "yy/MM/dd"),
}

class SearchMultiPlugin extends BasePlugin {
  ctx = { config: this.config, utils: this.utils, i18n: this.i18n }
  searcher = new Searcher(this.ctx)
  highlighter = new Highlighter(this.ctx)
  executor = new SearchExecutor({ ...this.ctx, searcher: this.searcher })
  explainPresenter = new ExplainPresenter({ ...this.ctx, searcher: this.searcher })
  grammarModal = getGrammarModal({ ...this.ctx, searcher: this.searcher })
  formatMeta = (() => {
    const getMeta = Object.hasOwn(FILE_META_FORMATTERS, this.config.META_FIELD) ? FILE_META_FORMATTERS[this.config.META_FIELD] : FILE_META_FORMATTERS.size
    return (fileCtx) => getMeta(fileCtx, this.utils)
  })()

  style = () => ({
    counter_prefix_text: this.i18n.t("matchedFiles") + "：",
    colors_style: this.config.HIGHLIGHT_COLORS
      .map((color, idx) => `.cm-sm-hit-${idx} { background-color: ${color} !important; }`)
      .join("\n"),
  })

  html = () =>
    `<fast-window
      id="plugin-search-multi"
      class="${this.config.COMPACT_MODE ? "is-compact" : ""}"
      hidden
      window-title="${this.pluginName}"
      window-resize="none"
      window-buttons="showGrammar|fa-question|${this.i18n.t("grammar")};close|fa-times">
      <div class="plugin-search-multi-header ${this.config.EXPLAIN_TRIGGER.map(t => `trigger-${t}`).join(" ")}">
        <form id="plugin-search-multi-form">
          <div class="plugin-search-multi-input-wrap">
            <input type="text">
            <div class="plugin-search-multi-modifiers">
              <div class="plugin-search-multi-case${this.config.CASE_SENSITIVE ? " is-active" : ""}" ty-hint="${this.i18n.t("$label.CASE_SENSITIVE")}">
                <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M1 18 6 6 12 18M3 14h7"/><circle cx="18" cy="14" r="4"/><path d="M22 10v8"/></svg>
              </div>
              <div class="plugin-search-multi-anchor${this.config.HIGHLIGHTS_MATCH_ANCHOR ? " is-active" : ""}" ty-hint="${this.i18n.t("$label.HIGHLIGHTS_MATCH_ANCHOR")}">
                <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 6H3v12h3"/><path d="M18 6h3v12h-3"/><path d="M9 10h6"/><path d="M9 14h4"/></svg>
              </div>
            </div>
          </div>
          <div class="plugin-search-multi-trigger">
            <svg class="sm-icon-run" xmlns="http://www.w3.org/2000/svg" width="15" height="15" viewBox="0 0 24 24" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 12h16M14 6l6 6-6 6"/></svg>
            <svg class="sm-icon-stop" xmlns="http://www.w3.org/2000/svg" width="15" height="15" viewBox="0 0 24 24"><rect x="5" y="5" width="14" height="14" rx="2.5" ry="2.5"/></svg>
          </div>
        </form>
        <div class="plugin-search-multi-explain"></div>
      </div>
      <div class="plugin-search-result is-idle">
        <div class="plugin-search-counter"></div>
        <div class="plugin-search-files"></div>
        <div class="plugin-search-highlights"></div>
      </div>
    </fast-window>`

  hotkey = () => [{ hotkey: this.config.HOTKEY, callback: this.call }]

  init = () => {
    this.entities = {
      panel: document.querySelector("#plugin-search-multi"),
      header: document.querySelector(".plugin-search-multi-header"),
      form: document.querySelector("#plugin-search-multi-form"),
      input: document.querySelector("#plugin-search-multi-form input"),
      anchorBtn: document.querySelector(".plugin-search-multi-anchor"),
      caseBtn: document.querySelector(".plugin-search-multi-case"),
      triggerBtn: document.querySelector(".plugin-search-multi-trigger"),
      explain: document.querySelector(".plugin-search-multi-explain"),
      result: document.querySelector(".plugin-search-result"),
      counter: document.querySelector(".plugin-search-counter"),
      files: document.querySelector(".plugin-search-files"),
      highlights: document.querySelector(".plugin-search-highlights"),
    }

    const resetUI = (isSearching) => {
      this.entities.counter.textContent = isSearching ? "0" : ""
      this.entities.files.replaceChildren()
      this.entities.highlights.replaceChildren()
    }
    this.fsm = new SearchStateMachine({
      onStateChange: (newState, oldState) => {
        this.entities.result.classList.remove(`is-${oldState}`)
        this.entities.result.classList.add(`is-${newState}`)
        this.entities.triggerBtn.classList.toggle("is-searching", newState === "searching")
      },
      onEnterIdle: () => resetUI(false),
      onEnterSearching: () => resetUI(true),
    })
  }

  process = () => {
    this.highlighter.process()

    const resetHighlight = () => !this.entities.panel.hidden && this.highlight()
    const rehighlight = () => !this.fsm.isSearching() && this.highlight()

    this.utils.eventHub.on(this.utils.eventHub.eventType.fileContentLoaded, () => resetHighlight())
    this.utils.createSmartInputHandler(this.entities.input, () => this._updateExplain(true))

    this.entities.files.addEventListener("click", ev => {
      const path = ev.target.closest(".plugin-search-item")?.dataset.path
      if (!path) return
      if (this.config.AUTO_FOCUS_FIRST_HIT) {
        if (path === this.utils.getFilePath()) {
          this.highlighter.jumpToFirstHit()
        } else {
          this.utils.eventHub.once(this.utils.eventHub.eventType.fileContentLoaded, filePath => {
            if (filePath === path) setTimeout(() => this.highlighter.jumpToFirstHit(), 500)
          })
        }
      }
      this.utils.openFile(path)
    })
    this.entities.triggerBtn.addEventListener("click", () => this.toggleSearch())
    this.entities.anchorBtn.addEventListener("click", () => {
      this.entities.anchorBtn.classList.toggle("is-active")
      this.highlighter.options.matchAnchor = (this.config.HIGHLIGHTS_MATCH_ANCHOR = !this.config.HIGHLIGHTS_MATCH_ANCHOR)
      rehighlight()
    })
    this.entities.caseBtn.addEventListener("click", () => {
      this.entities.caseBtn.classList.toggle("is-active")
      const sensitive = (this.config.CASE_SENSITIVE = !this.config.CASE_SENSITIVE)
      this.searcher.options.caseSensitive = sensitive
      this.highlighter.options.caseSensitive = sensitive
      this._updateExplain(true)
      rehighlight()
    })
    this.entities.panel.addEventListener("btn-click", ev => {
      if (ev.detail.action === "showGrammar") {
        this.grammarModal()
      } else if (ev.detail.action === "close") {
        this.hide()
      }
    })
    this.entities.form.addEventListener("submit", ev => {
      ev.preventDefault()
      this.search()
    })
    this.entities.input.addEventListener("keydown", ev => {
      if (ev.key === "Escape" || ev.key === "Backspace" && this.config.BACKSPACE_TO_HIDE && !this.entities.input.value) {
        this.hide()
      }
    })
  }

  search = async (rootPath = this.utils.getMountFolder(), input = this.entities.input.value) => {
    if (this.fsm.isSearching()) this.fsm.cancel()

    const ast = this._getAST(input)
    this._updateExplain(!ast)

    await this.executor.execute(ast, rootPath, {
      onEmpty: () => this.fsm.reset(),
      onStart: () => this.fsm.start(),
      onItem: this._createOnItemHandler(rootPath),
      onSuccess: () => this.fsm.success() && this.highlight(ast),
      onError: (err) => {
        const msg = err.name === "TimeoutError" ? this.i18n.t("error.timeout") : err.toString()
        this.utils.notification.show(msg, "error")
        this.fsm.fail()
        console.error(err)
      },
    })
  }

  cancelSearch = () => {
    this.executor.abort()
    if (this.fsm.cancel()) this.utils.notification.show("Search Aborted", "warning")
  }

  toggleSearch = async (rootPath, input) => {
    if (this.fsm.isSearching()) {
      this.cancelSearch()
    } else {
      await this.search(rootPath, input)
    }
  }

  highlight = (ast = this._getAST()) => {
    this.entities.highlights.replaceChildren()
    if (!ast) return

    try {
      const conditions = this.searcher.extractHighlightConditions(ast)
      const hitGroups = conditions.length === 0 ? null : this.highlighter.doSearch(conditions)
      if (!hitGroups) return
      const items = Object.entries(hitGroups).map(([cls, group]) =>
        h("div", { className: `plugin-hl-item ${cls}`, "data-pos": -1 },
          h("div", { className: "sm-hl-name", textContent: group.name }),
          h("div", { className: "sm-hl-count", textContent: group.hits.length }),
        ),
      )
      this.entities.highlights.append(...items)
    } catch (e) {
      this.utils.notification.show(e.toString(), "error")
      console.error(e)
    }
  }

  _getAST = (input = this.entities.input.value) => {
    input = input.trim()
    if (!input) return
    try {
      return this.searcher.parse(input)
    } catch (e) {
      this.utils.notification.show(e.message || e.toString(), "error", 5000)
      console.error(e)
    }
  }

  _updateExplain = (show = true) => {
    this.entities.header.classList.toggle("show-bubble", show)
    if (!show) return

    const el = this.entities.explain
    const val = this.entities.input.value.trim()
    if (!val) {
      el.replaceChildren()
      el.classList.remove("is-error")
      return
    }
    try {
      const ast = this.searcher.parse(val)
      this.explainPresenter.render(el, ast)
      el.classList.remove("is-error")
    } catch (e) {
      this.explainPresenter.renderError(el, e)
      el.classList.add("is-error")
      this.entities.header.classList.add("show-bubble")
    }
  }

  _createOnItemHandler = (rootPath) => {
    const maxRender = this.config.MAX_RESULT_ITEMS
    let count = 0
    const rafManager = this.utils.getRafManager()
    const fragment = document.createDocumentFragment()
    return (fileCtx, signal) => {
      count++
      if (maxRender < 0 || count <= maxRender) fragment.appendChild(this._toItemEl(rootPath, fileCtx))
      rafManager.schedule(() => {
        if (signal?.aborted) return
        this.entities.files.appendChild(fragment)
        this.entities.counter.textContent = String(count)
      })
    }
  }

  _toItemEl = (rootPath, fileCtx) => {
    const { dir, base, name } = this.utils.Package.Path.parse(fileCtx.path)
    const dirPath = this.config.RELATIVE_PATH ? dir.replace(rootPath, ".") : dir
    return h("div", { className: "plugin-search-item", "data-path": fileCtx.path },
      h("div", { className: "plugin-search-item-title" },
        h("div", { className: "plugin-search-item-name", textContent: this.config.SHOW_EXT ? base : name }),
        h("div", { className: "plugin-search-item-meta", textContent: this.formatMeta(fileCtx) }),
      ),
      h("div", { className: "plugin-search-item-path", textContent: dirPath + this.utils.separator }),
    )
  }

  hide = () => {
    this.entities.panel.hide()
    this.highlighter.clearSearch()
    this.cancelSearch()
    if (!this.config.RESTORE_LAST_QUERY) {
      this.entities.input.value = ""
      this.fsm.reset()
      this._updateExplain(false)
    }
  }

  show = () => {
    this.entities.panel.show()
    requestAnimationFrame(() => this.entities.input.select())
  }

  call = () => {
    if (this.entities.panel.hidden) {
      this.show()
    } else {
      this.hide()
    }
  }
}

module.exports = {
  plugin: SearchMultiPlugin,
}
