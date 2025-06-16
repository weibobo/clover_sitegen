const canvas = document.querySelector("canvas");
const id = canvas?.getAttribute("data-canvas");
if (!id) {
  throw new Error("No canvas id found");
}
const func = (window as any)["canvas_" + id];
if (!func) {
  throw new Error("No canvas function found");
}
func(canvas, document.body);
