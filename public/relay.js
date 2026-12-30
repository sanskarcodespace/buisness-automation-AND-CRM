(function () {
  const src = document.currentScript,
    bot = src.dataset.bot,
    origin = new URL(src.src).origin;
  if (!bot || !/^[a-f0-9-]{36}$/i.test(bot)) return;
  function mount() {
    const frame = document.createElement("iframe"),
      button = document.createElement("button");
    button.type = "button";
    button.setAttribute("aria-label", "Open chat");
    button.textContent = "💬";
    frame.title = "Customer support";
    frame.src = origin + "/widget/" + bot;
    frame.referrerPolicy = "no-referrer";
    frame.style.cssText =
      "position:fixed;display:none;z-index:2147483646;bottom:calc(12px + env(safe-area-inset-bottom));width:min(390px,100vw - 24px);height:min(600px,100dvh - 32px);border:0;border-radius:16px;box-shadow:0 8px 44px #102a2240";
    button.style.cssText =
      "position:fixed;display:none;z-index:2147483645;bottom:calc(18px + env(safe-area-inset-bottom));width:56px;height:56px;border-radius:50%;border:none;color:white;cursor:pointer;font-size:24px;padding:0;box-shadow:0 4px 22px #142d2444";
    let open = false;
    function toggle(on) {
      open = on;
      frame.style.display = on ? "block" : "none";
      button.style.display = on ? "none" : "block";
      if (on) frame.focus();
      else button.focus();
    }
    button.onclick = () => toggle(true);
    window.addEventListener("message", (e) => {
      if (
        e.origin !== origin ||
        e.source !== frame.contentWindow ||
        e.data?.relay !== bot
      )
        return;
      if (e.data.close) return toggle(false);
      const side = e.data.side === "Left" ? "left" : "right";
      frame.style[side] = "12px";
      button.style[side] = "18px";
      button.style.backgroundColor = e.data.color;
      if (!open) button.style.display = "block";
    });
    document.body.append(frame, button);
  }
  if (document.body) mount();
  else document.addEventListener("DOMContentLoaded", mount, { once: true });
})();
