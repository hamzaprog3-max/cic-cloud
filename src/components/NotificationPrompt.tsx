import { useEffect } from "react";
import { toast } from "@/hooks/use-toast";
import { useI18n } from "@/lib/i18n";
import { getVapidPublicKey, registerPushSubscription, urlBase64ToUint8Array } from "@/lib/push-registration";

const DENIED_KEY = "cic_push_denied_at";
const ASKED_KEY = "cic_push_asked";

const NotificationPrompt = () => {
  const { lang } = useI18n();

  useEffect(() => {
    let cancelled = false;
    let cleanupRef: (() => void) | null = null;

    const run = async () => {
      try {
        if (!("Notification" in window) || !("serviceWorker" in navigator) || !("PushManager" in window)) return;

        // Already granted: just ensure subscription saved
        if (Notification.permission === "granted") {
          await ensureSubscribed();
          return;
        }
        if (Notification.permission === "denied") return;

        // Don't re-ask within 7 days if user previously denied/dismissed
        const askedAt = parseInt(localStorage.getItem(DENIED_KEY) || "0", 10);
        if (askedAt && Date.now() - askedAt < 7 * 24 * 60 * 60 * 1000) return;

        // Browsers (esp. mobile/iOS) require a user gesture to show the permission prompt.
        // Wait for the first interaction, then ask once.
        const askOnGesture = async () => {
          cleanup();
          if (Notification.permission !== "default") {
            if (Notification.permission === "granted") await ensureSubscribed();
            return;
          }
          localStorage.setItem(ASKED_KEY, "1");
          try {
            const perm = await Notification.requestPermission();
            if (perm === "granted") {
              await ensureSubscribed();
              toast({
                title: lang === "ar" ? "تم تفعيل الإشعارات ✓" : "Notifications enabled ✓",
                description: lang === "ar" ? "هتوصلك التنبيهات الجديدة." : "You'll receive new alerts.",
              });
            } else {
              localStorage.setItem(DENIED_KEY, String(Date.now()));
            }
          } catch (e) {
            console.warn("[Push] requestPermission failed:", e);
          }
        };

        if (cancelled) return;
        const events = ["pointerdown", "touchstart", "keydown", "click"];
        const cleanup = () => events.forEach((ev) => window.removeEventListener(ev, askOnGesture));
        events.forEach((ev) => window.addEventListener(ev, askOnGesture, { once: true, passive: true }));
        cleanupRef = cleanup;
      } catch (err) {
        console.warn("[Push] auto-prompt failed:", err);
      }
    };

    const ensureSubscribed = async () => {
      const registration = await navigator.serviceWorker.ready;
      const vapidPublicKey = await getVapidPublicKey();
      const expectedKey = urlBase64ToUint8Array(vapidPublicKey);
      let subscription = await registration.pushManager.getSubscription();

      if (subscription) {
        const current = new Uint8Array(subscription.options.applicationServerKey || new ArrayBuffer(0));
        const same = current.length === expectedKey.length && current.every((b, i) => b === expectedKey[i]);
        if (!same) {
          await subscription.unsubscribe().catch(() => undefined);
          subscription = null;
        }
      }

      if (!subscription) {
        subscription = await registration.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: expectedKey.buffer.slice(0) as ArrayBuffer,
        });
      }

      await registerPushSubscription(subscription);
    };

    run();
    return () => {
      cancelled = true;
      cleanupRef?.();
    };
  }, [lang]);

  return null;
};

export default NotificationPrompt;
