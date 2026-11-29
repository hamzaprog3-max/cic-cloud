import { createRoot } from "react-dom/client";
import App from "./App.tsx";
import "./index.css";
import "./styles/apple-icloud.css";

createRoot(document.getElementById("root")!).render(<App />);

// Service Worker: only /sw-push.js on canonical host (cic-cloud.com or localhost).
// On any alias host (e.g. www.cic-cloud.com), unregister SWs and bounce to https://cic-cloud.com.
if ("serviceWorker" in navigator) {
  (async () => {
    try {
      const host = window.location.hostname;
      const isCanonicalOrLocal =
        host === "cic-cloud.com" || host === "localhost" || host === "127.0.0.1";

      if (!isCanonicalOrLocal) {
        const regs = await navigator.serviceWorker.getRegistrations();
        await Promise.all(regs.map((r) => r.unregister().catch(() => undefined)));
        window.location.replace(
          "https://cic-cloud.com" + window.location.pathname + window.location.search + window.location.hash
        );
        return;
      }

      // 1) Unregister any legacy service workers that aren't our push SW
      const regs = await navigator.serviceWorker.getRegistrations();
      for (const reg of regs) {
        const url = reg.active?.scriptURL || reg.installing?.scriptURL || reg.waiting?.scriptURL || "";
        if (url && !url.endsWith("/sw-push.js")) {
          console.log("[SW] Unregistering legacy SW:", url);
          await reg.unregister().catch(() => undefined);
        }
      }

      // 2) Register our push-capable SW
      const reg = await navigator.serviceWorker.register("/sw-push.js", { scope: "/" });
      reg.update().catch(() => undefined);

      // Check for updates on focus and visibility change
      window.addEventListener("focus", () => {
        reg.update().catch(() => undefined);
      });
      document.addEventListener("visibilitychange", () => {
        if (document.visibilityState === "visible") {
          reg.update().catch(() => undefined);
        }
      });

      // If a worker is waiting, activate it immediately
      if (reg.waiting) {
        reg.waiting.postMessage({ type: "SKIP_WAITING" });
      }

      reg.addEventListener("updatefound", () => {
        const newWorker = reg.installing;
        if (newWorker) {
          newWorker.addEventListener("statechange", () => {
            if (newWorker.state === "installed" && navigator.serviceWorker.controller) {
              newWorker.postMessage({ type: "SKIP_WAITING" });
            }
          });
        }
      });

      // 3) Ensure subscription is valid
      const { ensurePushSubscription } = await import("./lib/push-resubscribe");
      ensurePushSubscription({ silent: true });
    } catch (err) {
      console.warn("[SW] Setup failed:", err);
    }
  })();

  // Reload when a new Service Worker takes control (only when online)
  let refreshing = false;
  navigator.serviceWorker.addEventListener("controllerchange", () => {
    if (!refreshing && navigator.onLine) {
      refreshing = true;
      window.location.reload();
    }
  });

  navigator.serviceWorker.addEventListener("message", async (event) => {
    if (event.data?.type === "PUSH_SUBSCRIPTION_CHANGED") {
      const { ensurePushSubscription } = await import("./lib/push-resubscribe");
      ensurePushSubscription({ silent: true });
    }
  });
}
