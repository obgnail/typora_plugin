const createTransformer = (imageEl, getMaskElRect) => {
  const state = { scale: 1, rotate: 0, flipX: 1, flipY: 1, translateX: 0, translateY: 0, skewX: 0, skewY: 0 }

  imageEl.style.transform = `
    translate(var(--v-trans-x), var(--v-trans-y))
    scale(var(--v-flip-x), var(--v-flip-y))
    scale(var(--v-scale))
    rotate(var(--v-rotate))
    skew(var(--v-skew-x), var(--v-skew-y))`.trim()

  const apply = (toCenter = true) => {
    const s = imageEl.style
    s.setProperty("--v-scale", state.scale)
    s.setProperty("--v-rotate", `${state.rotate}deg`)
    s.setProperty("--v-flip-x", state.flipX)
    s.setProperty("--v-flip-y", state.flipY)
    s.setProperty("--v-trans-x", `${state.translateX}px`)
    s.setProperty("--v-trans-y", `${state.translateY}px`)
    s.setProperty("--v-skew-x", `${state.skewX}deg`)
    s.setProperty("--v-skew-y", `${state.skewY}deg`)
    if (toCenter) moveToCenter()
  }
  const moveToCenter = () => {
    if (!imageEl) return
    const { width: maskWidth, height: maskHeight } = getMaskElRect()
    const { width: imageWidth, height: imageHeight } = imageEl
    imageEl.style.left = `${(maskWidth - imageWidth) / 2}px`
    imageEl.style.top = `${(maskHeight - imageHeight) / 2}px`
  }
  const reset = () => {
    Object.assign(state, { scale: 1, rotate: 0, flipX: 1, flipY: 1, translateX: 0, translateY: 0, skewX: 0, skewY: 0 })
    apply()
  }
  const zoom = delta => setZoom(state.scale + delta)
  const setZoom = targetScale => {
    state.scale = Math.max(0.1, targetScale)
    apply()
  }
  const rotate = delta => {
    state.rotate += delta
    apply()
  }
  const flip = axis => {
    if (axis === "X") state.flipX *= -1
    if (axis === "Y") state.flipY *= -1
    apply()
  }
  const skew = (axis, delta) => {
    if (axis === "X") state.skewX += delta
    if (axis === "Y") state.skewY += delta
    apply()
  }
  const nudge = (axis, delta) => {
    if (axis === "X") state.translateX += delta
    if (axis === "Y") state.translateY += delta
    apply(false)
  }
  const getTranslate = () => ({ x: state.translateX, y: state.translateY })
  const setTranslate = (x, y) => {
    state.translateX = x
    state.translateY = y
    apply(false)
  }

  reset()

  return { apply, reset, zoom, setZoom, rotate, flip, skew, nudge, getTranslate, setTranslate }
}

const createGallery = (utils, { filter, strategies }) => {
  let images = []
  let idx = -1

  const STRATEGIES = {
    firstImage: list => list[0],
    inViewBoxImage: list => list.find(img => utils.isInViewBox(img)),
    closestViewBoxImage: list => list
      .reduce((closest, img) => {
        const distance = Math.abs(img.getBoundingClientRect().top - window.innerHeight / 2)
        return distance < closest.minDist ? { img, minDist: distance } : closest
      }, { img: null, minDist: Number.MAX_VALUE })
      .img,
  }

  const getTargetImage = images => {
    for (const name of strategies) {
      const img = STRATEGIES[name]?.(images)
      if (img) return img
    }
  }

  const init = targetImg => {
    images = [...utils.entities.querySelectorAllInWrite("img")].filter(filter)
    const target = (targetImg && images.includes(targetImg)) ? targetImg : getTargetImage(images)
    idx = images.indexOf(target)
    return infoAt(idx)
  }

  const clear = () => {
    images = []
    idx = -1
  }

  const step = s => {
    const len = images.length
    return len === 0 ? infoAt(-1) : jumpTo((idx + s + len) % len)
  }

  const jumpTo = targetIdx => {
    idx = Math.min(Math.max(targetIdx, 0), Math.max(images.length - 1, 0))
    return infoAt(idx)
  }

  const infoAt = idx => {
    const img = images[idx]
    const total = images.length
    return {
      img,
      idx,
      showIdx: total === 0 ? 0 : idx + 1,
      src: img?.getAttribute("src") ?? "",
      alt: img?.getAttribute("alt") ?? "",
      total,
      images,
    }
  }

  return { init, clear, step, jumpTo, infoAt }
}

const createCommands = (view, transformer, gallery, config) => {
  let playTimer = null
  const withDefault = (explicit, fallback, sign = 1) => sign * (explicit ?? fallback)

  const commands = {
    rotateLeft: deg => transformer.rotate(withDefault(deg, config.ROTATE_SCALE, -1)),
    rotateRight: deg => transformer.rotate(withDefault(deg, config.ROTATE_SCALE)),
    zoomOut: scale => transformer.zoom(withDefault(scale, config.ZOOM_SCALE, -1)),
    zoomIn: scale => transformer.zoom(withDefault(scale, config.ZOOM_SCALE)),
    hFlip: () => transformer.flip("X"),
    vFlip: () => transformer.flip("Y"),
    incHSkew: deg => transformer.skew("X", withDefault(deg, config.SKEW_SCALE)),
    decHSkew: deg => transformer.skew("X", withDefault(deg, config.SKEW_SCALE, -1)),
    incVSkew: deg => transformer.skew("Y", withDefault(deg, config.SKEW_SCALE)),
    decVSkew: deg => transformer.skew("Y", withDefault(deg, config.SKEW_SCALE, -1)),
    translateLeft: px => transformer.nudge("X", withDefault(px, config.TRANSLATE_SCALE, -1)),
    translateRight: px => transformer.nudge("X", withDefault(px, config.TRANSLATE_SCALE)),
    translateUp: px => transformer.nudge("Y", withDefault(px, config.TRANSLATE_SCALE, -1)),
    translateDown: px => transformer.nudge("Y", withDefault(px, config.TRANSLATE_SCALE)),
    originSize: () => setSize(true),
    fitScreen: () => setSize(false),
    autoSize: () => setSize(!view.isOriginSize()),
    restore: () => restore(),
    nextImage: () => switchImage(gallery.step(1)),
    previousImage: () => switchImage(gallery.step(-1)),
    firstImage: () => switchImage(gallery.jumpTo(0)),
    lastImage: () => switchImage(gallery.jumpTo(Infinity)),
    jumpTo: idx => switchImage(gallery.jumpTo(idx)),
    play: stop => play(stop),
    thumbnailNav: force => view.thumbnailNav(force),
    location: () => view.location(),
    download: () => view.download(),
    scroll: () => view.scrollToTarget(),
    waterfall: () => view.waterfall(),
    close: () => view.close(),
    info: () => view.showInfo(),
    dummy: () => null,
  }

  const setSize = origin => {
    view.changeSize(origin)
    transformer.setZoom(1)
  }
  const restore = () => {
    view.restoreSize()
    transformer.reset()
  }
  const switchImage = info => {
    if (!info) return
    view.renderImage(info)
    restore()
  }
  const play = (stop = false) => {
    if (!stop && !playTimer) {
      playTimer = setInterval(() => commands.nextImage(), config.AUTO_PLAY_INTERVAL * 1000)
      view.setPlayButtonState(true)
    } else {
      clearInterval(playTimer)
      playTimer = null
      view.setPlayButtonState(false)
    }
  }

  return commands
}

class ImageViewerPlugin extends BasePlugin {
  gallery = createGallery(this.utils, {
    filter: this.config.SKIP_BROKEN_IMAGES ? this.utils.isImgEmbed : () => true,
    strategies: [...this.config.FIRST_IMAGE_STRATEGIES, "closestViewBoxImage"],
  })
  transformer = null
  commands = null
  opMap = Object.fromEntries(Object.entries({
    dummy: "", info: "fa fa-info-circle", thumbnailNav: "fa fa-caret-square-o-down",
    waterfall: "fa fa-list", close: "fa fa-times", download: "fa fa-download",
    scroll: "fa fa-crosshairs", play: "fa fa-play", location: "fa fa-location-arrow",
    nextImage: "fa fa-angle-right", previousImage: "fa fa-angle-left",
    firstImage: "fa fa-fast-backward", lastImage: "fa fa-fast-forward",
    zoomOut: "fa fa-search-minus", zoomIn: "fa fa-search-plus",
    rotateLeft: "fa fa-rotate-left", rotateRight: "fa fa-rotate-right",
    hFlip: "fa fa-arrows-h", vFlip: "fa fa-arrows-v",
    translateLeft: "fa fa-arrow-left", translateRight: "fa fa-arrow-right",
    translateUp: "fa fa-arrow-up", translateDown: "fa fa-arrow-down",
    incHSkew: "fa fa-toggle-right", decHSkew: "fa fa-toggle-left",
    incVSkew: "fa fa-toggle-up", decVSkew: "fa fa-toggle-down",
    originSize: "fa fa-clock-o", fitScreen: "fa fa-codepen",
    autoSize: "fa fa-search-plus", restore: "fa fa-history",
  }).map(([op, icon]) => [op, { hint: this.i18n.t(`$option.operations.${op}`), icon }]))

  style = () => ({
    imageMaxWidth: this.config.IMAGE_MAX_WIDTH + "%",
    imageMaxHeight: this.config.IMAGE_MAX_HEIGHT + "%",
    toolPosition: this.config.TOOL_POSITION === "top" ? "initial" : 0,
    thumbnailPosition: this.config.TOOL_POSITION === "top" ? "bottom" : "top",
    blurLevel: this.config.BLUR_LEVEL + "px",
  })

  html = () => {
    const columns = `<div class="viewer-waterfall-col"></div>`.repeat(this.config.WATERFALL_COLUMNS)
    const messageList = this.config.SHOW_MESSAGE.map(m => `<div class="viewer-${m}"></div>`).join("")
    const operationList = this.config.TOOL_FUNCTION
      .filter(op => Object.hasOwn(this.opMap, op))
      .map(op => `<i class="${this.opMap[op].icon}" data-op="${op}" ty-hint="${this.opMap[op].hint}"></i>`)
      .join("")

    const navClass = this.config.SHOW_THUMBNAIL_NAV ? "" : "plugin-common-hidden"

    return `
      <div id="plugin-image-viewer" class="plugin-viewer-cover plugin-common-hidden">
        <div class="viewer-tool">
          <div class="viewer-message">${messageList}</div>
          <div class="viewer-options">${operationList}</div>
        </div>
        <div class="viewer-waterfall plugin-common-hidden">
          <div class="viewer-waterfall-container">${columns}</div>
        </div>
        <div class="viewer-nav ${navClass}"></div>
        <img class="viewer-image" alt=""/>
        <div class="viewer-item" action="previousImage"><i class="fa fa-angle-left"></i></div>
        <div class="viewer-item" action="nextImage"><i class="fa fa-angle-right"></i></div>
        <div class="plugin-viewer-cover viewer-mask"></div>
      </div>`
  }

  hotkey = () => [{ hotkey: this.config.HOTKEY, callback: this.call }]

  call = () => this.utils.isHidden(this.entities.viewer) ? this.show() : this.close()

  init = () => {
    const root = document.getElementById("plugin-image-viewer")
    this.entities = {
      viewer: root,
      mask: root.querySelector(".viewer-mask"),
      waterfall: root.querySelector(".viewer-waterfall"),
      nav: root.querySelector(".viewer-nav"),
      image: root.querySelector(".viewer-image"),
      msg: root.querySelector(".viewer-message"),
      ops: root.querySelector(".viewer-options"),
    }
    this.transformer = createTransformer(this.entities.image, () => this.entities.mask.getBoundingClientRect())
    this.commands = createCommands(this, this.transformer, this.gallery, this.config)
  }

  process = () => {
    this._dragImage()

    this.utils.eventHub.on(this.utils.eventHub.eventType.toggleSettingPage, hide => hide && this.close())

    if (this.config.DOUBLE_CLICK_TO_OPEN) {
      this.utils.entities.eWrite.addEventListener("dblclick", ev => {
        const img = ev.target.closest("img")
        if (img && this.utils.isHidden(this.entities.viewer)) this.show(img)
      })
    }
    if (this.config.CLICK_MASK_TO_EXIT) {
      this.entities.mask.addEventListener("click", this.call)
    }
    this.entities.viewer.addEventListener("click", ev => {
      const act = ev.target.closest(".viewer-item")?.getAttribute("action")
      if (act) this.commands[act]?.()
    })
    this.entities.viewer.addEventListener("wheel", ev => {
      if (this.utils.isShown(this.entities.waterfall)) return
      ev.preventDefault()
      this.resolveConfiguredHandlers(ev, "WHEEL")[ev.deltaY > 0 ? 1 : 0]?.()
    }, { passive: false })
    this.entities.ops.addEventListener("click", ev => {
      const op = ev.target.closest("[data-op]")?.dataset.op
      if (op) this.commands[op]?.(op.includes("rotate") ? 90 : undefined)
    })
    this.entities.nav.addEventListener("click", ev => {
      const idx = ev.target.closest(".viewer-thumbnail")?.dataset.idx
      if (idx) this.commands.jumpTo(parseInt(idx, 10))
    })
    this.entities.nav.addEventListener("wheel", ev => {
      ev.currentTarget.scrollLeft += ev.deltaY * 0.5
      ev.stopPropagation()
    }, { passive: true })
    this.entities.waterfall.addEventListener("click", ev => {
      const idx = ev.target.closest(".viewer-waterfall-item")?.dataset.idx
      this.commands.waterfall()
      if (idx) this.commands.jumpTo(parseInt(idx, 10))
    })
  }

  _dragImage = () => {
    const raf = this.utils.getRafManager()

    this.entities.image.addEventListener("mousedown", ev => {
      const executeAction = () => this.resolveConfiguredHandlers(ev, "MOUSEDOWN")[ev.button]?.()

      if (ev.button !== 0) return executeAction()
      ev.preventDefault()

      let isMoved = false
      const { clientX: startX, clientY: startY } = ev
      const { x: initialTx, y: initialTy } = this.transformer.getTranslate()

      this.entities.image.classList.add("dragging")

      const onMouseMove = ev => {
        const deltaX = ev.clientX - startX
        const deltaY = ev.clientY - startY
        if (!isMoved && Math.max(Math.abs(deltaX), Math.abs(deltaY)) > 3) isMoved = true
        raf.schedule(() => this.transformer.setTranslate(initialTx + deltaX, initialTy + deltaY))
      }
      const onMouseUp = () => {
        document.removeEventListener("mousemove", onMouseMove)
        document.removeEventListener("mouseup", onMouseUp)
        this.entities.image.classList.remove("dragging")
        raf.cancel()
        if (!isMoved) executeAction()
      }

      document.addEventListener("mousemove", onMouseMove)
      document.addEventListener("mouseup", onMouseUp)
    })
  }

  resolveConfiguredHandlers = (ev, method) => {
    const modifiers = []
    if (this.utils.metaKeyPressed(ev)) modifiers.push("CTRL")
    else if (ev.shiftKey) modifiers.push("SHIFT")
    else if (ev.altKey) modifiers.push("ALT")
    modifiers.push(method, "FUNCTION")
    const configKey = modifiers.join("_")
    return (this.config[configKey] || []).map(actionName => this.commands[actionName])
  }

  changeSize = (isOrigin = true) => {
    const value = isOrigin ? "initial" : ""
    const class_ = isOrigin ? "fa fa-search-minus" : "fa fa-search-plus"
    this.entities.image.style.maxWidth = value
    this.entities.image.style.maxHeight = value
    const autoSizeIcon = this.entities.ops.querySelector(`[data-op="autoSize"]`)
    if (autoSizeIcon) autoSizeIcon.className = class_
  }

  isOriginSize = () => this.entities.image.style.maxWidth === "initial"

  restoreSize = () => {
    this.entities.image.style.maxWidth = ""
    this.entities.image.style.maxHeight = ""
  }

  renderImage = imgInfo => {
    this._updateMessageBar(imgInfo)
    this._updateToolIcons(imgInfo.src)
    this._updateThumbnailActive(imgInfo.showIdx)
  }

  _updateMessageBar = ({ img, src, alt, showIdx, idx, total }) => {
    this.entities.image.setAttribute("src", src)
    this.entities.image.setAttribute("data-idx", idx)

    const { msg } = this.entities
    const indexEl = msg.querySelector(".viewer-index")
    const titleEl = msg.querySelector(".viewer-title")
    const sizeEl = msg.querySelector(".viewer-size")

    if (indexEl) indexEl.textContent = `[ ${showIdx} / ${total} ]`
    if (titleEl) titleEl.textContent = alt
    if (sizeEl) sizeEl.textContent = `${img?.naturalWidth ?? 0} × ${img?.naturalHeight ?? 0}`
  }

  _updateToolIcons = src => {
    const autoSize = this.entities.ops.querySelector(`[data-op="autoSize"]`)
    const download = this.entities.ops.querySelector(`[data-op="download"]`)
    if (autoSize) autoSize.className = "fa fa-search-plus"
    if (download) this.utils.toggleInvisible(download, !this.utils.isNetworkImage(src))
  }

  _updateThumbnailActive = showIdx => {
    this.entities.nav.querySelector(".select")?.classList.remove("select")
    const active = this.entities.nav.querySelector(`.viewer-thumbnail[data-idx="${showIdx - 1}"]`)
    if (active) {
      active.classList.add("select")
      active.scrollIntoView({ inline: "nearest", behavior: "smooth" })
    }
  }

  initThumbnailNav = (images, idx) => {
    this.entities.nav.innerHTML = images
      .map((img, i) => `<img class="viewer-thumbnail ${i === idx ? "select" : ""}" src="${img.src}" alt="${img.alt}" data-idx="${i}">`)
      .join("")
  }

  waterfall = () => {
    const { waterfall, nav, viewer } = this.entities
    const columns = [...waterfall.querySelectorAll(".viewer-waterfall-col")]
    const isHidden = this.utils.isHidden(waterfall)
    const toggleSiblings = hide => {
      [...viewer.children].forEach(el => {
        if (el !== waterfall && !el.classList.contains("viewer-mask")) {
          this.utils.toggleInvisible(el, hide)
        }
      })
    }

    this.utils.toggleInvisible(waterfall)

    if (isHidden) {
      columns.forEach(col => col.replaceChildren())
      toggleSiblings(true)
      const getMinHeightCol = () => columns.reduce((min, col) => col.offsetHeight < min.offsetHeight ? col : min, columns[0])
      ;[...nav.children].forEach(img => {
        img.classList.replace("viewer-thumbnail", "viewer-waterfall-item")
        getMinHeightCol().appendChild(img)
      })
      waterfall.querySelector(".viewer-waterfall-item.select")?.scrollIntoView()
    } else {
      const items = [...waterfall.querySelectorAll(".viewer-waterfall-item")]
        .sort((a, b) => parseInt(a.dataset.idx, 10) - parseInt(b.dataset.idx, 10))
      items.forEach(img => img.classList.replace("viewer-waterfall-item", "viewer-thumbnail"))
      nav.append(...items)
      toggleSiblings(false)
    }
  }

  showInfo = async () => {
    const dummy = this.i18n.t("$option.operations.dummy")
    const TRANSLATES = { arrowup: "↑", arrowdown: "↓", arrowleft: "←", arrowright: "→", " ": "␣" }
    const MODIFIERS = ["", "CTRL", "SHIFT", "ALT"]
    const MOUSE_CONFIGS = [
      { name: "MOUSEDOWN_FUNCTION", labels: ["leftClick", "middleClick", "rightClick"] },
      { name: "WHEEL_FUNCTION", labels: ["wheelUp", "wheelDown"] },
    ]
    const getHint = op => {
      const hint = this.opMap[op]?.hint
      return hint && hint !== dummy ? hint : null
    }
    const details = MOUSE_CONFIGS.reduce((acc, { name, labels }) => {
      const translatedLabels = this.i18n.array(labels, "mouse.")
      MODIFIERS.forEach(modifier => {
        const configKey = modifier ? `${modifier}_${name}` : name
        const config = this.config[configKey] || []
        const prefix = modifier ? `${modifier}+` : ""
        translatedLabels.forEach((evName, idx) => {
          const hint = getHint(config[idx])
          if (hint) acc[`${prefix}${evName}`] = hint
        })
      })
      return acc
    }, {})

    this.config.HOTKEY_FUNCTION.forEach(({ hotkey, fn }) => {
      const hint = getHint(fn)
      if (hint) details[TRANSLATES[hotkey.toLowerCase()] || hotkey] = hint
    })

    await this.utils.formDialog.modal({
      title: this.i18n.t("$option.operations.info"),
      schema: ({ Controls }) => [Controls.Table("info").ThMap({ name: "Action", desc: "Desc" }).Readonly(true)],
      data: { info: Object.entries(details).map(([name, desc]) => ({ name, desc })) },
    })
  }

  thumbnailNav = force => {
    this.config.SHOW_THUMBNAIL_NAV = !this.config.SHOW_THUMBNAIL_NAV
    this.utils.toggleInvisible(this.entities.nav, force)
  }

  setPlayButtonState = (isActive) => this.entities.ops.querySelector(`[data-op="play"]`)?.classList.toggle("active", isActive)

  location = () => {
    let src = this.entities.image.getAttribute("src")
    if (this.utils.isNetworkImage(src)) {
      this.utils.openUrl(src)
    } else if (this.utils.isSpecialImage(src)) {
      alert("This Image Cannot Locate")
    } else {
      src = decodeURI(window.removeLastModifyQuery(src))
      if (src) this.utils.showInFinder(src)
    }
  }

  download = async () => {
    const src = this.entities.image.getAttribute("src")
    if (!this.utils.isNetworkImage(src)) return
    const { ok, filepath } = await this.utils.downloadImage(src)
    ok ? this.utils.showInFinder(filepath) : alert("Download Image Failed")
  }

  scrollToTarget = () => {
    const idx = parseInt(this.entities.image.dataset.idx, 10)
    const { img } = this.gallery.infoAt(idx)
    this.close()
    this.utils.scrollTo(img, { height: 30 })
  }

  handleHotkey = (isRemove = false) => {
    this.config.HOTKEY_FUNCTION.forEach(item => {
      if (isRemove) {
        this.utils.hotkeyHub.unregister(item.hotkey)
      } else {
        this.utils.hotkeyHub.registerSingle(item.hotkey, this.commands[item.fn] || this.utils.noop)
      }
    })
  }

  show = (targetImg) => {
    document.activeElement.blur()
    this.handleHotkey(false)
    this.utils.show(this.entities.viewer)
    const { images, idx } = this.gallery.init(targetImg)
    this.initThumbnailNav(images, idx)
    this.commands.jumpTo(idx)
  }

  close = () => {
    this.handleHotkey(true)
    this.commands.play(true)
    this.utils.hide(this.entities.viewer)
    this.gallery.clear()
  }
}

module.exports = {
  plugin: ImageViewerPlugin,
}
