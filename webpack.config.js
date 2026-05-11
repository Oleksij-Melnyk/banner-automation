const path = require('path');
const WebpackObfuscator = require('webpack-obfuscator');
const MiniCssExtractPlugin   = require('mini-css-extract-plugin');
const CssMinimizerPlugin     = require('css-minimizer-webpack-plugin');
const TerserPlugin           = require('terser-webpack-plugin');

module.exports = {
  mode: 'production',
  entry: {
    app: './public/assets/js/script.js',
    admin: './public/assets/js/script_admin.js',
    zip_override: './public/assets/js/zip_override.js'
  },
  output: {
    filename: 'js/[name].bundle.js',
    path: path.resolve(__dirname, 'public/dist'),
    clean: true,
  },
  module: {
    rules: [
      {
        test: /\.css$/i,
        use: [MiniCssExtractPlugin.loader, 'css-loader'],
      },
    ],
  },
  plugins: [
    new MiniCssExtractPlugin({ filename: 'css/[name].bundle.css' }),
    new WebpackObfuscator(
      {
        rotateStringArray: true,
        stringArray: true,
        stringArrayThreshold: 0.75,
        compact: true,
        controlFlowFlattening: false,
      },
      ['**/*.css', '**/*.css.map']
    ),
  ],
  optimization: {
    minimizer: [
      new TerserPlugin({ /* можно добавить опции */ }),
      new CssMinimizerPlugin(),
    ],
  },
};