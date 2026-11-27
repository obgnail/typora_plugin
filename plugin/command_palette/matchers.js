const MATCH_FIELDS = { title: 3, subtitle: 2, hint: 1 }

const asText = (s) => typeof s === "string" ? s.toLowerCase() : null

const substringRanges = (text, kw) => {
  const ranges = []
  for (let i = text.indexOf(kw); i !== -1; i = text.indexOf(kw, i + 1)) {
    ranges.push([i, i + kw.length])
  }
  return ranges.length ? ranges : null
}

const subsequenceRanges = (text, kw) => {
  const ranges = []
  let matched = 0
  for (let i = 0; i < text.length && matched < kw.length; i++) {
    if (text[i] === kw[matched]) {
      const last = ranges.at(-1)
      if (last && last[1] === i) {
        last[1] = i + 1
      } else {
        ranges.push([i, i + 1])
      }
      matched++
    }
  }
  return matched === kw.length ? ranges : null
}

const scoreByPosition = (text, ranges) => {
  const pos = ranges[0][0]
  return pos === 0 ? 100 : text[pos - 1] === " " ? 60 : Math.max(10, 40 - pos)
}

const scoreByCompactness = (text, ranges, kw) => {
  const span = ranges.at(-1)[1] - ranges[0][0]
  const penalty = (kw.length - span) * 5
  return ranges.reduce((score, [start, end]) => {
    const len = end - start
    const wordBoundary = start === 0 || text[start - 1] === " "
    return score + 10 * len + 15 * (len - 1) + (wordBoundary ? 30 : 0)
  }, penalty)
}

const createMatcher = (findRanges, scoreRanges) => (item, keywords) => {
  const fields = Object.entries(MATCH_FIELDS).map(([name, weight]) => ({ name, weight, text: asText(item[name]) }))

  const hitsPerKeyword = keywords.map(kw =>
    fields.flatMap(({ name, weight, text }) => {
      const ranges = text && findRanges(text, kw)
      return ranges ? [{ name, ranges, score: scoreRanges(text, ranges, kw) * weight }] : []
    }),
  )
  if (hitsPerKeyword.some(hits => hits.length === 0)) return null

  const matches = {}
  for (const { name, ranges } of hitsPerKeyword.flat()) {
    if (!matches[name]) matches[name] = []
    matches[name].push(...ranges)
  }
  const score = hitsPerKeyword.reduce((sum, hits) => sum + Math.max(0, ...hits.map(h => h.score)), 0)
  return { score, matches }
}

const MATCHERS = {
  plain: createMatcher(substringRanges, () => 1),
  ranked: createMatcher(substringRanges, scoreByPosition),
  fuzzy: createMatcher(subsequenceRanges, scoreByCompactness),
}

module.exports = { MATCHERS, MATCH_FIELDS }
