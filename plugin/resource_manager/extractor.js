// This regular expression is from `File.editor.brush.inline.rules.image`
// Typora simplifies the image syntax from a context-free grammar to a regular grammar
const MD_IMG_REGEX = /(\!\[((?:\[[^\]]*\]|[^\[\]])*)\]\()(<?((?:\([^)]*\)|[^()])*?)>?[ \t]*((['"])((?:.|\n)*?)\6[ \t]*)?)(\)(?:\s*{([^{}\(\)]*)})?)/g
const HTML_IMG_REGEX = /<img\s+[^>\n]*?src=(["'])([^"'\n]+)\1[^>\n]*>/gi

const buildExtractors = ({ utils, findHtml, findMd }) => {
  const extractHtml = (text) => findHtml ? [...text.matchAll(HTML_IMG_REGEX)].map(m => m[2]) : []
  const extractMd = (text) => findMd ? [...text.matchAll(MD_IMG_REGEX)].map(m => m[4]) : []

  const regex = (text) => [...extractHtml(text), ...extractMd(text)]

  const markdownit = (text) => {
    const images = []
    const walk = (tokens) => {
      for (const token of tokens) {
        if (findMd && token.type === "image") {
          const src = token.attrGet("src")
          if (src) images.push(src)
        } else if (token.type === "html_inline" || token.type === "html_block") {
          images.push(...extractHtml(token.content))
        }
        if (token.children?.length) {
          walk(token.children)
        }
      }
    }
    walk(utils.parseMarkdown(text, {}))
    return images
  }

  const hybrid = (text) => [...new Set([...markdownit(text), ...regex(text)])]

  return { regex, markdownit, hybrid }
}

module.exports = buildExtractors
