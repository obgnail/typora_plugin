const _check = () => {
  if (File.isLocked) return null
  if (!window.getSelection().rangeCount) return null
  const tag = document.activeElement.tagName
  if (tag === "INPUT" || tag === "TEXTAREA") return null
  return File.editor.selection.getRangy()
}

const _notify = (range) => {
  const $mark = File.editor.getMarkElem(range.commonAncestorContainer)
  const cid = $mark.attr("cid")
  if (cid) {
    File.editor.store(cid)
    File.editor.undo.addSnap(cid, 1)
    File.editor.brush.addToQueue(cid)
    File.editor.brush.resume(true)
  }
}

const insertPair = (prefix, suffix, type) => {
  const range = _check()
  if (!range) return false
  if (!range.collapsed) return insertAround(prefix, suffix)

  const span = document.createElement("SPAN")
  span.className = "md-meta md-expand"
  if (type) span.setAttribute("md-inline", type)
  span.appendChild(document.createTextNode(prefix + suffix))

  range.insertNode(span)
  range.moveToBookmark({ containerNode: span, start: prefix.length, end: prefix.length })
  File.editor.selection.rangy.getSelection().setSingleRange(range)
  _notify(range)
  return true
}

const insertText = (text, offset = text.length) => {
  const range = _check()
  if (!range) return false
  const node = document.createTextNode(text)
  range.insertNode(node)
  range.setStart(node, offset)
  range.setEnd(node, offset)
  File.editor.selection.rangy.getSelection().setSingleRange(range)
  _notify(range)
  return true
}

const insertAround = (prefix, suffix) => {
  const range = _check()
  if (!range) return false

  const cac = range.commonAncestorContainer
  const $mark = File.editor.getMarkElem(cac)
  const container = $mark[0] || (cac.nodeType === document.ELEMENT_NODE ? cac : cac.parentElement)
  const bm = range.getBookmark(container)

  range.insertNodeAtEnd(document.createTextNode(suffix))
  range.insertNode(document.createTextNode(prefix))
  range.moveToBookmark({ containerNode: container, start: bm.start + prefix.length, end: bm.end + prefix.length + suffix.length })
  File.editor.selection.rangy.getSelection().setSingleRange(range)
  _notify(range)
  return true
}

const exposes = {
  pair: insertPair,
  text: insertText,
  around: insertAround,
}

module.exports = class Inserter {
  constructor() {
    Object.assign(this, exposes)
  }
}
