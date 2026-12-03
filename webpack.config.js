var Webpack = require("webpack");
var MinimizerPlugin = require("minimizer-webpack-plugin");
var wwwroot = __dirname + "/themes/material-flow/source";

module.exports = {
    cache: true,
    target: ["web", "es5"],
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
                    presets: ["@babel/preset-env"]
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
}