const escapeRegExp = (str) => String(str).replace(/[.*+?^${}()|[\]\\]/g, "\\$&")

const normalizeFlags = (flags = "", { caseSensitive = true, global = false } = {}) => {
  const set = new Set(String(flags).toLowerCase())
  if (!caseSensitive) set.add("i")
  set.add("u")
  set.delete("y")
  if (global) {
    set.add("g")
  } else {
    set.delete("g")
  }
  return [...set].join("")
}

module.exports = { escapeRegExp, normalizeFlags }
