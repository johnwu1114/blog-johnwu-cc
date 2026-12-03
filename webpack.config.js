var Webpack = require("webpack");
var MinimizerPlugin = require("minimizer-webpack-plugin");
var wwwroot = __dirname + "/themes/material-flow/source";

module.exports = (env, argv) => ({
    cache: true,
    target: ["web", "es5"],
    // 維持 webpack 3 `-d` 的 source map；production 不產生
    devtool: argv.mode === "development" ? "eval-cheap-module-source-map" : false,
    entry: {
        "bundle": [wwwroot + "/js/main.js"]
    },
    output: {
        path: wwwroot + "/js",
        filename: "[name].js",
    },
    resolve: {
        extensions: [".js"]
    },
    module: {
        rules: [{
            test: /\.js$/,
            exclude: [/node_modules/],
            use: {
                loader: "babel-loader",
                options: {
                    // 不讀 browserslist 設定，避免外部設定讓產物靜默變成非 ES5
                    presets: [["@babel/preset-env", { ignoreBrowserslistConfig: true }]]
                }
            }
        }]
    },
    optimization: {
        minimizer: [new MinimizerPlugin({ extractComments: false })]
    },
    plugins: [
        new Webpack.ProvidePlugin({
            $: wwwroot + "/js/lib/jquery-2.2.4.min.js",
            jQuery: wwwroot + "/js/lib/jquery-2.2.4.min.js",
            "window.jQuery": wwwroot + "/js/lib/jquery-2.2.4.min.js",
            Waves: wwwroot + "/js/lib/waves.min.js",
            ScrollReveal: wwwroot + "/js/lib/scrollreveal.min.js"
        }),
    ]
});