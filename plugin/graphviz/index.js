class GraphvizPlugin extends BasePlugin {
  hotkey = () => [{ hotkey: this.config.HOTKEY, callback: this.call }]

  call = () => this.utils.insertBlockCode(null, this.config.LANGUAGE, this.config.TEMPLATE)

  process = () => {
    const parser = this.utils.thirdPartyDiagramParser
    parser.register({
      lang: this.config.LANGUAGE,
      mappingLang: null,
      destroyWhenUpdate: false,
      interactiveMode: this.config.INTERACTIVE_MODE,
      metaConfigSchema: {
        ...parser.helpers.styleMetaConfigSchema.wrapDefaultStyle({
          height: this.config.DEFAULT_FENCE_HEIGHT,
          backgroundColor: this.config.DEFAULT_FENCE_BACKGROUND_COLOR,
        }),
        engine: { type: "string", enum: ["dot", "neato", "fdp", "sfdp", "twopi", "circo", "osage", "patchwork"], default: "dot" },
        yInvert: { type: "boolean", default: false },
      },
      checkSelector: ".plugin-graphviz-content",
      wrapElement: `<div class="plugin-graphviz-content"></div>`,
      lazyLoadFunc: this.lazyLoad,
      renderStyleGetter: parser.helpers.renderStyle.base,
      createFunc: this.create,
      updateFunc: null,
      destroyFunc: null,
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
    this.Viz = await global.Viz.instance()  // loads WASM
  }

  getVersion = () => this.Viz.graphvizVersion
}

module.exports = { plugin: GraphvizPlugin }
