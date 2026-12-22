// React DOM handles SVG attribute casing, escaping and number serialization.
const { createElement: h } = require("react");
const tags = ["svg", "circle", "ellipse", "g", "path", "rect", "line", "polyline", "polygon"];
for (const tag of tags) {
  exports[tag[0].toUpperCase() + tag.slice(1)] = function Shape(props) {
    const { testID: _id, ...rest } = props;
    return h(tag, rest);
  };
}
exports.__esModule = true;
exports.default = exports.Svg;
