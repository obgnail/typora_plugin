const { TextEngine } = require("./typora_text_engine.js")
const { normalizeFlags } = require("./regex.js")

/**
 * The Monkey Patch Base
 * Relies on `this.searchStatus` mimicking Typora's native search object
 * to leverage the official `clearSearch`/`unmarkSpan` cleanup routines.
 */
class Highlighter {
  constructor({ utils, config }) {
    this.utils = utils
    this.engine = new TextEngine(utils)
    this.options = {
      caseSensitive: config.CASE_SENSITIVE,
      maxHighlights: config.MAX_HIGHLIGHTS,
      matchAnchor: config.HIGHLIGHTS_MATCH_ANCHOR,
      barDuration: config.HIGHLIGHT_BAR_DURATION,
    }
    this.searchStatus = this._createInitialStatus()
  }

  process = () => {
    document.querySelector(".plugin-search-highlights").addEventListener("mousedown", ev => {
      const item = ev.target.closest(".plugin-hl-item")
      if (!item) return
      const cls = [...item.classList.values()].find(c => c.startsWith("cm-sm-hit"))
      if (!cls) return
      if (this.isClosed()) this.doSearch()
      this._activateGroup(cls, parseInt(item.dataset.pos), ev.button === 0)
    })
  }

  doSearch = (conditions = this.searchStatus.conditions) => {
    this.clearSearch()
    if (!conditions?.length) {
      return this.searchStatus.hitGroups
    }

    this._initializeSearchStatus(conditions)

    this.engine.scanAll({
      options: this.options,
      conditions: this.searchStatus.conditions,
      pattern: this.searchStatus.regexp,
      hooks: {
        shouldContinue: () => this.searchStatus.hits.length <= this.options.maxHighlights,
        validateMatch: (rule, contextNode) => this._isAnchorMatched(rule, contextNode),
        onDOMHit: ({ rule, range, hitContext, control }) => {
          hitContext.highlightCls = `cm-sm-hit-${rule.id}`
          const hit = File.editor.EditHelper.markRange(range, hitContext.highlightCls)
          this._expandInlineParents(hit)
          this._pushHit(hit, hitContext.highlightCls, control)
        },
        getCMHighlightClass: (rule) => `sm-hit-${rule.id}`,
        onCMHit: ({ rule, cm, cid, start, end, control }) => {
          const hitCls = `cm-sm-hit-${rule.id}`
          this._pushHit({ isCm: cm, cid, start, end, highlightCls: hitCls }, hitCls, control)
        },
        onFutureCMHit: ({ rule, cid, containerNode, start, end, control }) => {
          const hitCls = `cm-sm-hit-${rule.id}`
          this._pushHit({ cid, containerNode, start, end, highlightCls: hitCls, isFutureCm: true }, hitCls, control)
        },
        onCMReady: (cid, cm) => {
          this.searchStatus.hits.filter(h => h.cid === cid).forEach(h => {
            h.isCm = cm
            h.isFutureCm = false
          })
        },
      },
    })

    this._registerAutoClearSearch()
    return this.searchStatus.hitGroups
  }

  jumpToFirstHit = () => {
    const cls = Object.keys(this.searchStatus.hitGroups).find(c => this.searchStatus.hitGroups[c].hits.length)
    if (cls) this._activateGroup(cls, -1, true)
  }

  highlightNext = (cls, beforePos, increment) => {
    const { hits } = this.searchStatus.hitGroups[cls]
    const beforeHit = this.searchStatus.curSelection || hits[0]
    const currentPos = this._wrapPos(beforePos + (increment ? 1 : -1), hits.length)
    const targetHit = hits[currentPos]

    if (beforeHit.isCm) {
      beforeHit.isCm.execCommand(increment ? "goDocStart" : "goDocEnd")
    }

    $(".md-focus").removeClass("md-focus")

    // JIT init for lazy CodeMirror elements
    if (targetHit.isFutureCm) {
      const cm = File.editor.fences.addCodeBlock(targetHit.cid)
      this.engine.removeFutureCid(targetHit.cid)
      this.searchStatus.hits.filter(h => h.cid === targetHit.cid).forEach(h => {
        h.isCm = cm
        h.isFutureCm = false
      })
    }

    this.searchStatus.curSelection = targetHit

    let markerEl = targetHit
    if (targetHit.isCm) {
      const cm = targetHit.isCm
      cm.doc.setSelection(cm.posFromIndex(targetHit.start), cm.posFromIndex(targetHit.end))
      const scroller = cm.getScrollerElement()
      if (scroller) {
        markerEl = scroller.querySelector(".CodeMirror-selectedtext")
        $(scroller).closest("[cid]").addClass("md-focus")
      }
    } else {
      $(targetHit).closest("[cid]").addClass("md-focus")
    }
    if (markerEl) {
      this.utils.scrollTo(markerEl)
      this._showHighlightMarker(markerEl)
    }
    return currentPos
  }

  _wrapPos = (pos, length) =>   !Number.isFinite(pos) || pos >= length ? 0 : pos < 0 ? length - 1 : pos

  clearSearch = () => {
    if (this.isClosed()) return

    this.engine.clearAll()
    this.utils.entities.querySelectorAllInWrite(".plugin-hl-bar").forEach(el => el.remove())
    if (File.editor.sourceView.inSourceMode) {
      if (this.searchStatus?.hits.length) {
        File.editor.fences.clearSearchAll()
        File.editor.sourceView.cm.focus()
      }
    } else {
      File.editor.mathInline.renderAll(false)
      File.editor.searchPanel.searchStatus = this.searchStatus
      File.editor.searchPanel.clearSearch()
      File.editor.fences.clearSearchAll()
      this.utils.entities.querySelectorAllInWrite(`[class*="cm-sm-hit"]`).forEach(e => File.editor.EditHelper.unmarkSpan(e))
    }

    this.searchStatus = this._createInitialStatus(true)
  }

  isClosed = () => this.searchStatus.regexp === null

  _activateGroup = (cls, pos, increment) => {
    const hits = this.searchStatus.hitGroups[cls]?.hits
    if (!hits?.length) return

    const newPos = this.highlightNext(cls, pos, increment)
    const item = document.querySelector(`.plugin-hl-item.${cls}`)
    if (item) {
      item.dataset.pos = newPos
      item.querySelector(".sm-hl-count").textContent = `${newPos + 1} / ${hits.length}`
    }
  }

  _createInitialStatus = (keepConditions = false) => ({
    regexp: null,
    hits: [],
    hitGroups: {},
    curSelection: null,
    conditions: keepConditions ? (this.searchStatus?.conditions || []) : [],
  })

  _initializeSearchStatus = (conditions) => {
    this.searchStatus.conditions = conditions
    this.searchStatus.hitGroups = Object.fromEntries(conditions.map(c => [`cm-sm-hit-${c.id}`, { name: c.name, hits: [] }]))
    this.searchStatus.regexp = new RegExp(
      conditions.map(c => `(?:${c.pattern})`).join("|"),
      normalizeFlags("", {
        caseSensitive: this.options.caseSensitive && !conditions.some(c => c.flags.includes("i")),
        global: true,
      }),
    )
  }

  _pushHit = (hit, highlightCls, control) => {
    this.searchStatus.hits.push(hit)
    this.searchStatus.hitGroups[highlightCls].hits.push(hit)
    if (this.searchStatus.hits.length > this.options.maxHighlights) {
      control.stop()
    }
  }

  _isAnchorMatched(cond, contextNode) {
    if (!this.options.matchAnchor || !cond.anchor) return true
    if (typeof contextNode?.closest !== "function") return cond.anchor === "#write"
    if (!contextNode.closest(cond.anchor)) return cond.anchor === "#write" && contextNode.closest("#typora-source") !== null
    return true
  }

  _expandInlineParents = (hit) => {
    const isMetaContent = hit.closest(".md-meta, .md-content, script")
    if (isMetaContent) {
      hit.closest("[md-inline]")?.classList.add("md-search-expand")
    } else {
      hit.querySelectorAll(".md-meta, .md-content, script").forEach(el => el.closest("[md-inline]")?.classList.add("md-search-expand"))
    }
  }

  _showHighlightMarker = (marker) => {
    document.querySelectorAll(".plugin-hl-outline").forEach(el => el.classList.remove("plugin-hl-outline"))
    marker.classList.add("plugin-hl-outline")

    const bar = document.createElement("div")
    bar.className = "plugin-hl-bar"
    marker.append(bar)

    const markerRect = marker.getBoundingClientRect()
    const writeRect = this.utils.entities.eWrite.getBoundingClientRect()
    const cbRect = (bar.offsetParent || document.documentElement).getBoundingClientRect()

    bar.style.setProperty("--hl-left", `${writeRect.left - cbRect.left}px`)
    bar.style.setProperty("--hl-top", `${markerRect.top - cbRect.top}px`)
    bar.style.setProperty("--hl-width", `${writeRect.width}px`)
    bar.style.setProperty("--hl-height", `${markerRect.height}px`)

    if (this.options.barDuration >= 0) setTimeout(() => bar?.remove(), this.options.barDuration)
  }

  _registerAutoClearSearch = () => {
    document.addEventListener("mousedown", ev => {
      if (this.searchStatus.hits.length === 0) return
      if (ev.target.closest("#plugin-search-multi")) {
        this._registerAutoClearSearch()
      } else {
        this.clearSearch()
      }
    }, { capture: true, once: true })
  }
}

module.exports = Highlighter
