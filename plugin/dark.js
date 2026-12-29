class DarkModePlugin extends BasePlugin {
  className = "plugin-dark"
  inMode = this.config.ENABLE_BY_DEFAULT

  style = () => `@media (prefers-color-scheme: light) { .${this.className} { filter: invert(.9) hue-rotate(.5turn); } }`

  hotkey = () => [{ hotkey: this.config.HOTKEY, callback: this.call }]

  isActive = () => Boolean(this.inMode)
  enableDark = () => this._toggleDark(true)
  disableDark = () => this._toggleDark(false)
  toggleDark = () => {
    this._toggleDark(!this.inMode)
    const msg = this.i18n.t(this.inMode ? "modeEnabled" : "modeDisabled")
    this.utils.notification.show(msg)
  }

  _toggleDark = enable => {
    document.documentElement.classList.toggle(this.className, enable)
    this.inMode = enable
  }

  process = () => this.inMode && this.enableDark()

  call = (action, meta) => this.toggleDark()
}

module.exports = {
  plugin: DarkModePlugin,
}
