(() => {
  if (window.top !== window) return;
  const ACCENT = "rgba(229,72,77,0.95)";
  const mount = () => {
    if (document.getElementById("__autoguide_cursor")) return;
    const dot = document.createElement("div");
    dot.id = "__autoguide_cursor";
    dot.style.cssText =
      "position:fixed;left:0;top:0;width:22px;height:22px;margin:-11px 0 0 -11px;border-radius:50%;" +
      "background:" + ACCENT + ";box-shadow:0 0 0 4px rgba(255,255,255,0.95),0 2px 8px rgba(0,0,0,0.35);" +
      "z-index:2147483647;pointer-events:none;opacity:0;";
    document.documentElement.appendChild(dot);
    window.addEventListener(
      "mousemove",
      (e) => {
        dot.style.opacity = "1";
        dot.style.transform = "translate(" + e.clientX + "px," + e.clientY + "px)";
      },
      true
    );
    window.addEventListener(
      "mousedown",
      (e) => {
        const ring = document.createElement("div");
        ring.style.cssText =
          "position:fixed;left:" + e.clientX + "px;top:" + e.clientY + "px;width:18px;height:18px;" +
          "margin:-9px 0 0 -9px;border-radius:50%;border:4px solid " + ACCENT + ";" +
          "z-index:2147483646;pointer-events:none;box-sizing:border-box;";
        document.documentElement.appendChild(ring);
        try {
          ring.animate(
            [
              { transform: "scale(1)", opacity: 1 },
              { transform: "scale(3.2)", opacity: 0 },
            ],
            { duration: 550 }
          );
        } catch (err) {}
        setTimeout(() => ring.remove(), 600);
      },
      true
    );
  };
  if (document.documentElement) mount();
  else document.addEventListener("DOMContentLoaded", mount);
})();
