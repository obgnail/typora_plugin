const createSoloProcess = () => {
  let current = null

  const kill = () => {
    if (!current) return
    const child = current
    current = null
    if (process.platform === "win32") {
      require("child_process").exec(`taskkill /pid ${child.pid} /T /F`)
    } else {
      child.kill()
    }
  }

  const running = () => current !== null

  const run = (command, options, hooks) => {
    kill()
    const child = require("child_process").spawn(command, { ...options, shell: true })
    current = child
    const alive = () => current === child
    child.stdout.setEncoding("utf8")
    child.stderr.setEncoding("utf8")
    child.stdout.on("data", data => alive() && hooks.onData(data))
    child.stderr.on("data", data => alive() && hooks.onErr(data))
    child.on("error", err => alive() && hooks.onErr(err.toString() + "\n"))
    child.on("close", (code, signal) => {
      if (alive()) {
        current = null
        hooks.onClose(code, signal)
      }
    })
  }

  return { run, kill, running }
}

class RipgrepPlugin extends BasePlugin {
  _rg = createSoloProcess()

  style = () => true

  html = () =>
    `<div id="plugin-ripgrep" class="plugin-common-panel plugin-common-hidden">
      <form id="plugin-ripgrep-form">
        <div class="plugin-ripgrep-prefix"><b>rg</b></div>
        <input type="text" placeholder='[options] PATTERN [path]'/>
      </form>
      <div class="plugin-ripgrep-output plugin-common-hidden"><pre tabindex="0"></pre></div>
    </div>`

  hotkey = () => [{ hotkey: this.config.HOTKEY, callback: this.call }]

  init = () => {
    this.entities = {
      panel: document.getElementById("plugin-ripgrep"),
      form: document.getElementById("plugin-ripgrep-form"),
      input: document.querySelector("#plugin-ripgrep-form input"),
      output: document.querySelector(".plugin-ripgrep-output"),
      pre: document.querySelector(".plugin-ripgrep-output pre"),
    }
  }

  process = () => {
    this.entities.form.addEventListener("submit", ev => {
      ev.preventDefault()
      this.ripgrep()
    })
    this.entities.form.addEventListener("keydown", ev => {
      const toHide = ev.key === "Escape" || (ev.key === "Backspace" && this.config.BACKSPACE_TO_HIDE && !this.entities.input.value)
      if (toHide) this._dismiss()
    })
  }

  call = () => this.utils.isShown(this.entities.panel) ? this._hide() : this._show()

  _show = () => {
    this.utils.show(this.entities.panel)
    if (!this.config.RESTORE_LAST_QUERY) this.entities.input.value = ""
    this.entities.input.select()
  }

  _hide = () => {
    this.utils.hide(this.entities.panel)
    this._stopSearch()
  }

  _dismiss = () => {
    if (this.config.ESCAPE_MODE === "graceful" && this._rg.running()) {
      this._stopSearch()
    } else {
      this._hide()
    }
  }

  _stopSearch = () => this._rg.kill()

  /** @example: ripgrep("--max-filesize 2M -g *.md XXX", (code, signal) => console.log("finish code:", code)) */
  ripgrep = (rawInput = this.entities.input.value, onClose = this.utils.noop) => {
    const addErrClass = this.utils.once(() => this.entities.pre.classList.add("error"))
    const onData = data => data && this.entities.pre.append(data)
    const onErr = data => {
      onData(data)
      addErrClass()
    }
    this._resetOutput()
    this._ripgrep(rawInput, { onData, onErr, onClose })
  }

  _ripgrep = (rawInput, { onData, onErr, onClose }) => {
    const rgPath = reqnode("vscode-ripgrep").rgPath.replace("node_modules.asar", "node_modules")
    const options = { cwd: File.getMountFolder(), stdio: ["ignore", "pipe", "pipe"] }
    const defaultArgs = this.config.DEFAULT_ARGS.trim()
    const command = defaultArgs ? `"${rgPath}" ${defaultArgs} ${rawInput}` : `"${rgPath}" ${rawInput}`
    this._rg.run(command, options, { onData, onErr, onClose })
  }

  _resetOutput = () => {
    const { pre, output } = this.entities
    pre.textContent = ""
    pre.classList.remove("error")
    this.utils.show(output)
  }
}

module.exports = {
  plugin: RipgrepPlugin,
}
