const scanTemplates = async (utils, folders, maxDepth) => {
  if (!folders?.length) return []

  const { Path: { extname }, FsExtra: { readFile } } = utils.Package
  const templates = []
  await Promise.all(folders.map(async (folder) => {
    try {
      await utils.walkDir({
        dir: utils.resolvePluginPath(folder),
        fileFilter: (name) => extname(name).toLowerCase() === ".md",
        fileParamsGetter: async (path, file) => ({ file, content: await readFile(path, "utf-8") }),
        onFile: ({ file, content }) => templates.push({ name: file.replace(/\.md$/i, ""), text: content }),
        signal: AbortSignal.timeout(30 * 1000),
        maxDepth,
      })
    } catch (err) {
      console.error(`Failed to scan template folder "${folder}":`, err)
    }
  }))
  return templates
}

const uniqByName = (templates) => [...new Map(templates.map(t => [t.name, t])).values()]

const createTemplateEngine = (plugin) => {
  const { utils } = plugin

  const builtins = (ctx) => {
    const fns = {
      title: () => ctx.title,
      folder: () => utils.getCurrentDirPath(),
      mountFolder: () => utils.getMountFolder(),
      filepath: () => utils.Package.Path.join(fns.folder(), ctx.title),
      uuid: () => utils.getUUID(),
      randomInt: (floor, ceil) => utils.randomInt(floor, ceil),
      randomStr: (length) => utils.randomString(length),
      timestamp: () => ctx.date.getTime(),
      formatDate: (format, locale) => utils.dateTimeFormat(ctx.date, format, locale),
      datetime: (locale) => fns.formatDate("yyyy-MM-dd HH:mm:ss", locale),
      date: (locale) => fns.formatDate("yyyy-MM-dd", locale),
      time: (locale) => fns.formatDate("HH:mm:ss", locale),
      weekday: (locale) => fns.formatDate("ddd", locale),
      dateOffset: (offset = 0, format = "yyyy-MM-dd", locale) => {
        const timestamp = fns.timestamp() + (parseInt(offset) || 0) * (24 * 60 * 60 * 1000)
        return utils.dateTimeFormat(new Date(timestamp), format, locale)
      },
      yesterday: (format, locale) => fns.dateOffset(-1, format, locale),
      tomorrow: (format, locale) => fns.dateOffset(1, format, locale),
    }
    for (const { enable, name, callback } of plugin.config.TEMPLATE_VARIABLES) {
      if (!enable) continue
      try {
        const fn = eval(callback)
        if (typeof fn === "function") fns[name] = fn
      } catch (e) {
        console.error(`Invalid template variable "${name}":`, e)
      }
    }
    return fns
  }

  const render = (tpl, ctx) => {
    if (!tpl) return ""
    const fns = builtins(ctx)
    return tpl.replace(/\{\{\s*([a-zA-Z0-9_$]+)(?:\((.*?)\))?\s*\}\}/g, (origin, fnName, argsStr) => {
      const fn = fns[fnName]
      if (typeof fn !== "function") return origin
      try {
        const args = argsStr ? eval(`[${argsStr}]`) : []
        return fn.apply(plugin, args)
      } catch (e) {
        console.error(`Template error in ${fnName}:`, e)
        return origin
      }
    })
  }

  return { render }
}

class TemplaterPlugin extends BasePlugin {
  _engine = createTemplateEngine(this)

  hotkey = () => [{ hotkey: this.config.HOTKEY, callback: this.call }]

  process = () => {
    this.utils.eventHub.on(this.utils.eventHub.eventType.allPluginsHadInjected, async () => {
      const scanned = await scanTemplates(this.utils, this.config.TEMPLATE_FOLDERS, this.config.SCAN_MAX_DEPTH)
      this.config.TEMPLATE.push(...scanned)
    })
  }

  call = async anchorNode => {
    if (!this.utils.getMountFolder()) {
      const message = this.i18n.t("error.onBlankPage")
      await this.utils.showMessageBox({ type: "error", title: this.pluginName, message })
      return
    }

    const templates = uniqByName(this.config.TEMPLATE)
    if (templates.length === 0) return
    const getTplCnt = (name) => templates.find(tpl => tpl.name === name)?.text ?? ""
    const { response, data } = await this.utils.formDialog.modal({
      title: this.pluginName,
      schema: ({ Group, Controls }) => [
        Group(
          Controls.Select("template").Label(this.i18n.t("$label.TEMPLATE.text")).Options(templates.map(t => t.name)),
          Controls.Text("filename").Label(this.i18n.t("filename")).Placeholder(this.i18n.t("createCopyIfEmpty")),
          Controls.Switch("autoOpen").Label(this.i18n.t("$label.AUTO_OPEN")),
        ),
        Controls.Textarea("preview").Label(this.i18n.t("preview")).Rows(8),
      ],
      data: {
        filename: "",
        autoOpen: this.config.AUTO_OPEN,
        template: templates[0].name,
        preview: templates[0].text,
      },
      watchers: [{
        triggers: ["template"],
        effect: { $update: { preview: (ctx) => getTplCnt(ctx.getValue("template")) } },
      }],
    })
    if (response === 1) {
      const { filename, preview, autoOpen } = data
      await this._writeFile(filename, preview, autoOpen)
    }
  }

  _writeFile = async (filename, tpl, autoOpen) => {
    if (filename && !filename.endsWith(".md")) {
      filename += ".md"
    }
    filename = await this.utils.newFilePath(filename)
    if (!filename) return
    const { Path } = this.utils.Package
    const content = this._engine.render(tpl, {
      title: Path.basename(filename, Path.extname(filename)),
      date: new Date(),
    })
    const ok = await this.utils.writeFile(filename, content)
    if (ok && autoOpen) {
      this.utils.openFile(filename)
    }
  }
}

module.exports = {
  plugin: TemplaterPlugin,
}
