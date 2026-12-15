const self = (rules) => ({ $self: rules })
const each = (rules) => ({ $each: rules })
const row = (rules) => ({ $row: rules })
const and = (...rules) => Object.assign(...rules)

const notEqual = (n) => ({ name: "notEqual", args: n })
const pattern = (p) => ({ name: "pattern", args: p })

const minItems = (min) => ({ name: "minItems", args: min })
const maxItems = (max) => ({ name: "maxItems", args: max })
const minLength = (min) => ({ name: "minLength", args: min })
const maxLength = (max) => ({ name: "maxLength", args: max })

const url = "url"
const regex = "regex"
const path = "path"
const required = "required"
const array = "array"
const notZero = notEqual(0)
const hotkey = pattern(/^((ctrl|shift|alt)\+)*[\w`]+$/i)
const codeMirrorKey = pattern(/^((Ctrl|Alt|Shift|Cmd|Mod)-)*[\w\[\]';,.\/\\`=-]+$/)
const fileExt = pattern(/^([a-zA-Z0-9]+)?$/)
const codingLang = pattern(/^[a-zA-Z0-9#+.\-]+$/)
const hexColor = pattern(/^#([a-f0-9]{8}|[a-f0-9]{6}|[a-f0-9]{4}|[a-f0-9]{3})$/i)
const variable = pattern(/^[a-zA-Z_][a-zA-Z0-9_]*$/i)
const lettersAndNumbers = pattern(/^[a-zA-Z0-9]+$/)
const gestures = pattern(/^[↖↗↘↙←↑→↓]+$/u)

const hotkeys = each([required, hotkey])

const chartStyles = {
  DEFAULT_FENCE_HEIGHT: required,
  DEFAULT_FENCE_BACKGROUND_COLOR: required,
  TEMPLATE: required,
}

module.exports = {
  window_tab: {
    TAB_MIN_WIDTH: required,
    TAB_MAX_WIDTH: required,
    MAX_TAB_NUM: notZero,
    DRAG_NEW_WINDOW_THRESHOLD: notZero,
    CLOSE_HOTKEY: hotkeys,
    SWITCH_PREVIOUS_TAB_HOTKEY: hotkeys,
    SWITCH_NEXT_TAB_HOTKEY: hotkeys,
    SWITCH_LAST_ACTIVE_TAB_HOTKEY: hotkeys,
    SORT_TABS_HOTKEY: hotkeys,
    SAVE_TABS_HOTKEY: hotkeys,
    OPEN_SAVED_TABS_HOTKEY: hotkeys,
    COPY_PATH_HOTKEY: hotkeys,
    TOGGLE_TAB_BAR_HOTKEY: hotkeys,
  },
  search_multi: {
    ALLOW_EXT: each(fileExt),
    IGNORE_FOLDERS: each(required),
    TIMEOUT: notZero,
    MAX_ENTITIES: notZero,
    MAX_DEPTH: notZero,
    MAX_RESULT_ITEMS: notZero,
    HIGHLIGHT_BAR_DURATION: notZero,
  },
  commander: {
    EXTRA_ENV_VARS: row({
      key: [required, variable],
    }),
    BUILTIN: row({
      name: [required, lettersAndNumbers],
      cmd: required,
    }),
  },
  md_padding: {
    IGNORE_WORDS: each(required),
    IGNORE_PATTERNS: each([required, regex]),
  },
  markmap: {
    CANDIDATE_COLOR_SCHEMES: each([required, array]),
    "DOWNLOAD_OPTIONS.FOLDER": path,
    "DOWNLOAD_OPTIONS.FILENAME": required,
    "DOWNLOAD_OPTIONS.BACKGROUND_COLOR": [required, hexColor],
    "DOWNLOAD_OPTIONS.TEXT_COLOR": [required, hexColor],
    "DOWNLOAD_OPTIONS.OPEN_CIRCLE_COLOR": [required, hexColor],
    NODE_TEXT_TEMPLATE: required,
    DEFAULT_FENCE_HEIGHT: required,
    DEFAULT_FENCE_BACKGROUND_COLOR: [required, hexColor],
    "DEFAULT_FENCE_OPTIONS.height": required,
    "DEFAULT_FENCE_OPTIONS.backgroundColor": [required, hexColor],
    FENCE_TEMPLATE: required,
  },
  auto_number: {
    FONT_FAMILY: required,
    LAYOUTS: row({
      name: required,
    }),
  },
  fence_enhance: {
    BUTTON_SIZE: required,
    BUTTON_COLOR: required,
    BUTTON_PADDING: required,
    BUTTON_TOP: required,
    BUTTON_RIGHT: required,
    EXCLUDE_LANGUAGE_ON_INDENT: each(codingLang),
    HIGHLIGHT_PATTERN: [required, regex],
    HIGHLIGHT_LINE_COLOR_BY_LANGUAGE: required,
    HIGHLIGHT_LINE_COLOR_ON_HOVER: required,
    HIGHLIGHT_LINE_COLOR_ON_FOCUS: required,
    HIGHLIGHT_LINE_COLOR_ON_LINE_NUMBER_CLICK: required,
    CODE_TITLE_PATTERN: [required, regex],
    CUSTOM_BUTTONS: row({
      ICON: required,
      ON_CLICK: required,
    }),
    SWAP_PREVIOUS_LINE: codeMirrorKey,
    SWAP_NEXT_LINE: codeMirrorKey,
    COPY_PREVIOUS_LINE: codeMirrorKey,
    COPY_NEXT_LINE: codeMirrorKey,
    INSERT_LINE_PREVIOUS: codeMirrorKey,
    INSERT_LINE_NEXT: codeMirrorKey,
    JUMP_TO_PREVIOUS_FENCE: codeMirrorKey,
    JUMP_TO_NEXT_FENCE: codeMirrorKey,
    CUSTOM_HOTKEYS: row({
      HOTKEY: [required, codeMirrorKey],
      CALLBACK: required,
    }),
  },
  sidebar_enhance: {
    FONT_WEIGHT: required,
    OPEN_BY_SYSTEM_EXT: each(fileExt),
    OPEN_BY_TYPORA_EXT: each(fileExt),
    HIDDEN_NODE_PATTERNS: each([required, regex]),
    COUNT_EXT: each(fileExt),
    IGNORE_FOLDERS: each(required),
    SIDEBAR_ICONS: row({
      icon: required,
      extensions: each([required, fileExt]),
    }),
  },
  text_stylize: {
    "TOOL_PARAMS.TITLE_FONT_SIZE": required,
    "TOOL_PARAMS.FONT_FAMILY": required,
    "TOOL_PARAMS.EMPHASIS_STYLE": required,
    "TOOL_PARAMS.BLUR_RADIUS": required,
    "TOOL_PARAMS.FOREGROUND_COLOR": [required, hexColor],
    "TOOL_PARAMS.BACKGROUND_COLOR": [required, hexColor],
    "TOOL_PARAMS.BORDER_COLOR": [required, hexColor],
    PANEL_WIDTH: required,
    COLOR_TABLE: each([required, array]),
    CUSTOM_TOOLS: row({
      name: [required, variable],
      icon: required,
      invoke: required,
    }),
    ACTION_HOTKEYS: row({
      hotkey: [required, hotkey],
    }),
  },
  mouse_gestures: {
    GESTURES: row({
      path: [required, gestures],
      execute: required,
    }),
  },
  slash_commands: {
    TRIGGER_REGEXP: [required, regex],
    COMMANDS: row({
      icon: required,
      keyword: [required, lettersAndNumbers],
      callback: required,
    }),
  },
  cjk_symbol_pairing: {
    AUTO_PAIR_SYMBOLS: row({
      input: [required, maxLength(1)],
      output: [required, maxLength(1)],
    }),
    AUTO_CONVERT_SYMBOLS: row({
      input: [required, maxLength(1)],
      output: [required, maxLength(1)],
    }),
  },
  right_click_menu: {
    MENUS: row({
      NAME: required,
    }),
  },
  hotkeys: {
    CUSTOM_HOTKEYS: row({
      hotkey: [required, hotkey],
    }),
  },
  resource_manager: {
    RESOURCE_EXT: each(fileExt),
    MARKDOWN_EXT: each(fileExt),
    MAX_ENTITIES: notZero,
    MAX_DEPTH: notZero,
    IGNORE_FOLDERS: each(required),
  },
  pie_menu: {
    BUTTONS: row({
      CALLBACK: required,
    }),
  },
  asset_root_redirect: {
    ROOT_PATH: required,
    IGNORE_GLOB_FILES: each(required),
  },
  editor_width_slider: {
    WIDTH_RATIO: notZero,
  },
  article_uploader: {
    "upload.wordpress.hostname": required,
    "upload.wordpress.loginUrl": [required, url],
    "upload.wordpress.username": required,
    "upload.wordpress.password": required,
    "upload.cnblog.username": required,
    "upload.cnblog.password": required,
    "upload.csdn.cookie": required,
  },
  updater: {
    UPDATE_LOOP_INTERVAL: notZero,
    START_UPDATE_INTERVAL: notZero,
    PROXY: url,
  },
  kanban: {
    KANBAN_TASK_DESC_MAX_HEIGHT: notZero,
    TEMPLATE: required,
  },
  chat: {
    "DEFAULT_OPTIONS.senderNickname": required,
    "DEFAULT_OPTIONS.timeNickname": required,
    TEMPLATE: required,
  },
  timeline: {
    BACKGROUND_COLOR: required,
    TITLE_COLOR: required,
    TITLE_FONT_SIZE: required,
    TITLE_FONT_WEIGHT: required,
    LINE_COLOR: required,
    LINE_WIDTH: required,
    CIRCLE_COLOR: required,
    CIRCLE_DIAMETER: required,
    TIME_COLOR: required,
    CIRCLE_TOP: required,
    TEMPLATE: required,
  },
  echarts: chartStyles,
  chart: chartStyles,
  vega_lite: {
    ...chartStyles,
    "RESOURCE_URI.vega": [required, url],
    "RESOURCE_URI.vega_lite": [required, url],
    "RESOURCE_URI.vega_embed": [required, url],
  },
  wavedrom: {
    ...chartStyles,
    SKIN_FOLDER: [required, path],
  },
  function_plot: chartStyles,
  calendar: chartStyles,
  abc: chartStyles,
  drawIO: {
    ...chartStyles,
    RESOURCE_URI: [required, url],
    PROXY: url,
  },
  infographic: {
    ...chartStyles,
    RESOURCE_URI: [required, url],
  },
  plantUML: {
    ...chartStyles,
    SERVER_URL: [required, url],
    PROXY: url,
  },
  marp: {
    TEMPLATE: required,
  },
  callouts: {
    FONT_FAMILY: required,
    NETWORK_ICON_URL: [required, url],
    CALLOUTS: row({
      type: [required, variable],
      icon: required,
      background_color: required,
      left_line_color: required,
    }),
    DEFAULT_BACKGROUND_COLOR: required,
    DEFAULT_LEFT_LINE_COLOR: required,
    DEFAULT_ICON: required,
    TEMPLATE: required,
  },
  templater: {
    TEMPLATE_VARIABLES: row({
      name: [required, variable],
      callback: required,
    }),
    TEMPLATE: row({
      name: required,
    }),
    TEMPLATE_FOLDERS: each([required, path]),
    SCAN_MAX_DEPTH: notZero,
  },
  image_viewer: {
    THUMBNAIL_HEIGHT: required,
    HOTKEY_FUNCTION: row({
      hotkey: [required, hotkey],
    }),
  },
  markdownlint: {
    BUTTON_WIDTH: required,
    BUTTON_HEIGHT: required,
    BUTTON_RIGHT: required,
    BUTTON_BORDER_RADIUS: required,
    BUTTON_PASS_COLOR: [required, hexColor],
    BUTTON_ERROR_COLOR: [required, hexColor],
    CUSTOM_RULE_FILES: each([required, path]),
  },
  action_buttons: {
    BUTTON_SIZE: required,
    BUTTON_ICON_SIZE: required,
    BUTTON_BORDER_RADIUS: required,
    BUTTON_BOX_SHADOW: required,
    BUTTON_BOX_SHADOW_ON_HOVER: required,
    BUTTON_GAP: required,
    POSITION_RIGHT: required,
    POSITION_BOTTOM: required,
    BUTTONS: row({
      icon: required,
    }),
  },
}
