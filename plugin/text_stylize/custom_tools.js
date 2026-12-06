const RULES = [
  [e => typeof e?.name !== "string", `missing name`],
  [e => typeof e?.icon !== "string", "missing icon"],
  [e => typeof e?.invoke !== "string", "missing invoke"],
]

const violationOf = e => RULES.find(([bad]) => bad(e))?.[1]

const compile = (src, utils) => {
  const fn = utils.safeEval(src)
  if (typeof fn !== "function") throw new TypeError("invoke must evaluate to a function")
  return fn
}

const toTool = (e, utils) => {
  const fn = compile(e.invoke, utils)
  const invoke = s => {
    try {
      fn(s)
    } catch (err) {
      console.error(`[text_stylize] custom tool "${e.name}" threw`, err)
    }
  }
  return [e.name, { icon: e.icon, hint: utils.escape(typeof e.hint === "string" ? e.hint : e.name), invoke }]
}

const loadCustomTools = (toolDefs, utils) => {
  const taken = new Set()

  const attempt = e => {
    const fail = reason => {
      console.error(`[text_stylize] custom tool "${e?.name ?? "?"}": ${reason}, skipped`)
      return null
    }
    const problem = violationOf(e) ?? (taken.has(e.name) ? "name conflict" : null)
    if (problem) return fail(problem)
    taken.add(e.name)
    try {
      return toTool(e, utils)
    } catch (err) {
      return fail(err.message)
    }
  }

  return Object.fromEntries(toolDefs.map(attempt).filter(Boolean))
}

module.exports = loadCustomTools
