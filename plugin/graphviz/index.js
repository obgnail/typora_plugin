class GraphvizPlugin extends BasePlugin {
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
        engine: { type: "string", enum: ["dot", "neato", "fdp", "sfdp", "twopi", "circo", "osage", "patchwork"], default: "dot" },
        yInvert: { type: "boolean", default: false },
      },
      checkSelector: ".plugin-graphviz-content",
      wrapElement: `<div class="plugin-graphviz-content"></div>`,
      lazyLoadFunc: this.lazyLoad,
      beforeRenderFunc: null,
      renderStyleGetter: parser.helpers.renderStyle.wrapMeta(meta => ({ display: "flex", justifyContent: meta.align })),
      createFunc: this.create,
      updateFunc: null,
      destroyFunc: null,
      beforeExportToNative: null,
      beforeExportToHTML: null,
      exportStyleGetter: () => parser.helpers.exportStyle.svg(this.config.LANGUAGE),
      versionGetter: this.getVersion,
    })
  }

  create = async ($wrap, content, meta) => {
    const svg = this.Viz.renderSVGElement(content, { engine: meta.engine, yInvert: meta.yInvert })
    $wrap.empty().append(svg)
    return svg
  }

  lazyLoad = async () => {
    await this.utils.insertScript(this.config.RESOURCE_URI)
    if (!global.Viz) {
      throw new Error("Viz.js loading failed: Typora version is too low or RESOURCE_URI is incompatible")
    }
    this.Viz = await global.Viz.instance()  // Loads Wasm
  }

  getVersion = () => this.Viz?.graphvizVersion
}

module.exports = { plugin: GraphvizPlugin }
