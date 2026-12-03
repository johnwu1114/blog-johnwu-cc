require("./lib/waves.min.js");
require("./lib/scrollreveal.min.js");

require("./lib/jquery-2.2.4.min.js");
require("./lib/jquery.fitvids.js");

// 非關鍵計數等頁面載入完成，再於閒置時執行。
window.runAfterPageLoad = function (callback) {
    function afterLoad() {
        if (window.requestIdleCallback) window.requestIdleCallback(callback, { timeout: 2000 });
        else setTimeout(callback, 0);
    }
    if (document.readyState === "complete") afterLoad();
    else window.addEventListener("load", afterLoad, { once: true });
};

require("./app.js");