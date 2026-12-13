const createHistoryManager = (maxEntries = 100, normalize, isSame) => {
  let history = []
  let idx = -1

  return {
    get history() {
      return history
    },
    get currentIndex() {
      return idx
    },
    get current() {
      return idx >= 0 ? history[idx] : null
    },
    push: (item) => {
      item = normalize(item) ?? item
      if (isSame(item, history[idx])) return

      // If the current pointer is not at the end of the history record,
      // it indicates that the user has performed a "back" operation.
      // At this time, adding a new record requires removing subsequent history records
      if (idx < history.length - 1) {
        history = history.slice(0, idx + 1)
      }
      if (history.length >= maxEntries) {
        history = history.slice(1)
      }
      history.push(item)
      idx = history.length - 1
    },
    goBack: () => {
      if (idx <= 0) return null
      idx--
      return history[idx]
    },
    goForward: () => {
      if (idx >= history.length - 1) return null
      idx++
      return history[idx]
    },
    clear: () => {
      history.length = 0
      idx = -1
    },
  }
}

class CursorHistoryPlugin extends BasePlugin {
  cursorManager = createHistoryManager(
    this.config.MAX_HISTORY_ENTRIES,
    (c) => c.pos ? { ...c, type: "fences-pos" } : c,
    (c1, c2) => {
      if (!c1 || !c2 || c1.id !== c2.id) return false
      const isSameStart = c1.start !== undefined && c1.start === c2.start
      const isSamePos = c1.pos !== undefined && c2.pos !== undefined && c1.pos.line === c2.pos.line && c1.pos.ch === c2.pos.ch
      return isSameStart || isSamePos
    },
  )

  hotkey = () => [
    { hotkey: this.config.HOTKEY_GO_FORWARD, callback: this.goForward },
    { hotkey: this.config.HOTKEY_GO_BACK, callback: this.goBack },
  ]

  process = () => {
    $("#write").on("cursorChange", (ev, meta) => {
      const cmd = File.editor.selection.buildUndo()
      if (cmd?.type === "cursor") {
        this.cursorManager.push(cmd)
      }
    })
  }

  goBack = () => this.jump(this.cursorManager.goBack())
  goForward = () => this.jump(this.cursorManager.goForward())
  jump = (cursor) => {
    if (!cursor) {
      this.utils.notification.show(this.i18n._t("global", "nothingToDo"), "warn")
      return
    }
    File.editor.undo.exeCommand(cursor)
    this.utils.scrollTo(cursor.id, { focus: false, moveCursor: false, showHiddenEls: false })
  }
}

module.exports = {
  plugin: CursorHistoryPlugin,
}
