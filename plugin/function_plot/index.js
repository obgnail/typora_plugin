class FunctionPlotPlugin extends BasePlugin {
  driver = this.utils.identity

  hotkey = () => [{ hotkey: this.config.HOTKEY, callback: this.call }]

  call = () => this.utils.insertBlockCode(null, this.config.LANGUAGE, this.config.TEMPLATE)

  process = () => {
    const parser = this.utils.thirdPartyDiagramParser
    parser.register({
      lang: this.config.LANGUAGE,
      mappingLang: "javascript",
      destroyWhenUpdate: false,
      interactiveMode: this.config.INTERACTIVE_MODE,
      metaConfigSchema: {
        ...parser.helpers.styleMetaConfigSchema.wrapDefaultStyle({
          height: this.config.DEFAULT_FENCE_HEIGHT,
          backgroundColor: this.config.DEFAULT_FENCE_BACKGROUND_COLOR,
        }),
        align: { type: "string", enum: ["left", "center", "right"], valueAliases: { l: "left", c: "center", r: "right" }, default: this.config.CHART_ALIGN },
        legend: { type: "boolean", default: this.config.SHOW_LEGEND },
      },
      checkSelector: ".plugin-function-plot-content",
      wrapElement: `<div class="plugin-function-plot-content"></div>`,
      lazyLoadFunc: this.lazyLoad,
      beforeRenderFunc: null,
      renderStyleGetter: parser.helpers.renderStyle.wrapMeta(meta => ({ display: "flex", justifyContent: meta.align })),
      createFunc: this.create,
      updateFunc: this.update,
      destroyFunc: this.destroy,
      beforeExportToNative: null,
      beforeExportToHTML: this.beforeExportToHTML,
      exportStyleGetter: null,
      versionGetter: this.getVersion,
    })
  }

  create = ($wrap, content, meta) => {
    const options = this._toOptions(content)
    const instance = this.driver().create($wrap[0], options)
    this._applyLegend($wrap, meta)
    return instance
  }

  update = ($wrap, content, instance, meta) => {
    const options = this._toOptions(content)
    instance.update(options)
    this._applyLegend($wrap, meta)
  }

  _toOptions = (content) => {
    let options = {}
    eval(content)
    return options
  }

  _applyLegend = ($wrap, meta) => this.utils.toggleInvisible($wrap[0].querySelector(".top-right-legend"), meta.legend === false)

  destroy = instance => instance.destroy()

  lazyLoad = () => this.driver = require("./factory.js")

  beforeExportToHTML = (preview, instance) => {
    preview.querySelector(".tip")?.remove()
    preview.querySelector(".top-right-legend")?.remove()
  }

  getVersion = () => "1.26.1"
}

module.exports = {
  plugin: FunctionPlotPlugin,
}
