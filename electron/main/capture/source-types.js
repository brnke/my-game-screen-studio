
const { SOURCE_TYPE } = require("../../../shared/constants.js");

const WINDOW_STATUS = {
  OK: "ok",
  BLACK: "black",
  MINIMIZED: "minimized",
  EXCLUSIVE_FULLSCREEN: "exclusive-fullscreen",
  SUB_WINDOW: "sub-window-detected",
};

module.exports = { SOURCE_TYPE, WINDOW_STATUS };
