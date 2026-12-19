// The Expo preset, exactly as Expo applies it when this file is absent, plus
// one build-time rewrite: only the icons the app draws are bundled
// (scripts/babel-lucide-icons.js).
module.exports = function (api) {
  api.cache(true);
  return {
    presets: ["babel-preset-expo"],
    plugins: [require.resolve("./scripts/babel-lucide-icons.js")],
  };
};
