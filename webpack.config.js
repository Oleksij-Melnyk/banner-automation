const path = require('path');
const MiniCssExtractPlugin   = require('mini-css-extract-plugin');
const CssMinimizerPlugin     = require('css-minimizer-webpack-plugin');
const TerserPlugin           = require('terser-webpack-plugin');

module.exports = {
  mode: 'production',
  entry: {
    app: './public/assets/js/script.js',
    admin: './public/assets/js/script_admin.js'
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
    new MiniCssExtractPlugin({
      filename: 'css/[name].bundle.css'
    }),
  ],
  optimization: {
    minimizer: [
      new TerserPlugin({ /* можно добавить опции */ }),
      new CssMinimizerPlugin(),
    ],
  },
};