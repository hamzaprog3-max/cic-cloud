import { useState, useEffect } from "react";
import { motion } from "framer-motion";
import { auth, db, type Notification } from "@/lib/store";
import { useI18n } from "@/lib/i18n";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Bell, Send, Clock, RefreshCw, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { safeFormatDate, normalizeLink } from "@/lib/utils";
import { ar, enUS } from "date-fns/locale";

const NotificationManager = () => {
  const { t, lang } = useI18n();
  const locale = lang === "ar" ? ar : enUS;
  const user = auth.getCurrentUser();
  const isOwner = user.role === "owner";
  const [notifications, setNotifications] = useState<Notification[]>([]);
  const [title, setTitle] = useState("");
  const [message, setMessage] = useState("");
  const [targetAudience, setTargetAudience] = useState("all");
  const [targetYear, setTargetYear] = useState("all");
  const [link, setLink] = useState("");
  const [loading, setLoading] = useState(false);

  const loadNotifications = async () => {
    const data = await db.getNotifications();
    setNotifications(data);
  };

  useEffect(() => { loadNotifications(); }, []);

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !message.trim()) { toast.error(t("notif.titleMessageReq")); return; }
    setLoading(true);

    try {
      const safeLink = link.trim() ? normalizeLink(link) : null;
      await db.addNotification({
        title: title.trim(),
        message: message.trim(),
        target_audience: targetAudience,
        target_year: targetYear === "all" ? null : targetYear,
        link: safeLink,
        sent_by: isOwner ? "owner" : (user.displayName || "moderator"),
      });

      // Try to show a local notification for the sender (safely using Service Worker for Android compatibility)
      if ("Notification" in window && "serviceWorker" in navigator && window.Notification.permission === "granted") {
        navigator.serviceWorker.ready.then(registration => {
          registration.showNotification(title.trim(), { body: message.trim(), icon: "/logo.png" }).catch(e => console.log("Local notif error", e));
        }).catch(() => { /* ignore */ });
      }

      await loadNotifications();
      setTitle(""); setMessage(""); setLink("");
      toast.success(t("notif.sentSuccess"));
    } catch {
      toast.error(t("notif.sentFail"));
    } finally {
      setLoading(false);
    }
  };

  const handleDeleteNotification = async (id: string) => {
    try {
      await db.deleteNotification(id);
      await loadNotifications();
      toast.success(lang === "ar" ? "تم حذف الإشعار ✅" : "Notification deleted ✅");
    } catch (err: any) {
      toast.error(err?.message || (lang === "ar" ? "فشل حذف الإشعار" : "Failed to delete notification"));
    }
  };

  return (
    <div className="grid lg:grid-cols-3 gap-8">
      <motion.div initial={{ opacity: 0, x: 20 }} animate={{ opacity: 1, x: 0 }} className="lg:col-span-1">
        <div className="glass-card rounded-2xl p-6 sticky top-24">
          <h2 className="font-display font-semibold text-lg mb-4 flex items-center gap-2">
            <Send className="w-5 h-5 text-primary" /> {t("notif.sendNotification")}
          </h2>
          <form onSubmit={handleSend} className="space-y-3">
            <Input placeholder={t("notif.title")} value={title} onChange={e => setTitle(e.target.value)} className="bg-secondary/50" />
            <Textarea placeholder={t("notif.message")} value={message} onChange={e => setMessage(e.target.value)} className="bg-secondary/50 min-h-[80px]" />
            <div className="grid grid-cols-2 gap-2">
              <Select value={targetAudience} onValueChange={setTargetAudience}>
                <SelectTrigger className="bg-secondary/50"><SelectValue placeholder={t("notif.targetAudience")} /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">الكل (طالب/مشرف)</SelectItem>
                  <SelectItem value="cs">علوم الحاسب (CS)</SelectItem>
                  <SelectItem value="ai_cyber">الذكاء الاصطناعي (AI & Cyber)</SelectItem>
                  <SelectItem value="bachelor">بكالوريا (Bachelor)</SelectItem>
                </SelectContent>
              </Select>
              <Select value={targetYear} onValueChange={setTargetYear}>
                <SelectTrigger className="bg-secondary/50"><SelectValue placeholder={lang === "ar" ? "الصف المستهدف" : "Target Year"} /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">{lang === "ar" ? "كل الصفوف" : "All Years"}</SelectItem>
                  <SelectItem value="1">{lang === "ar" ? "الصف الأول" : "1st Year"}</SelectItem>
                  <SelectItem value="2">{lang === "ar" ? "الصف الثاني" : "2nd Year"}</SelectItem>
                  <SelectItem value="3">{lang === "ar" ? "الصف الثالث" : "3rd Year"}</SelectItem>
                  <SelectItem value="4">{lang === "ar" ? "الصف الرابع" : "4th Year"}</SelectItem>
                  <SelectItem value="2b">{lang === "ar" ? "الصف الثاني - بكالوريا" : "2nd Year - Bachelor"}</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <Input placeholder={t("notif.optionalLink")} value={link} onChange={e => setLink(e.target.value)} className="bg-secondary/50" />
            <Button type="submit" className="w-full" disabled={loading}>
              {loading ? t("notif.sending") : t("notif.send")}
            </Button>

            {isOwner && (
            <div className="pt-3 border-t border-border/50">
              <Button 
                type="button" 
                variant="outline" 
                className="w-full text-xs text-amber-500 border-amber-500/30 hover:bg-amber-500/10 flex items-center justify-center gap-1.5"
                disabled={loading}
                onClick={async () => {
                  const confirmed = window.confirm(lang === "ar" ? "هل تريد تحديث كاش السيرفر فوراً وإرسال إشعار تحديث للجميع؟" : "Refresh server cache immediately and notify all users?");
                  if (!confirmed) return;
                  setLoading(true);
                  try {
                    await db.refreshPublicCache();
                    await db.addNotification({
                      title: "تحديث جديد لمنصة CIC 🚀",
                      message: "تم تحديث المنصة وتحسين الأداء وتحديث البيانات للجميع.",
                      target_audience: "all",
                      target_year: null,
                      link: "/",
                      sent_by: "owner",
                    });
                    toast.success(lang === "ar" ? "تم تحديث كاش السيرفر وإرسال الإشعار بنجاح ✅" : "Server cache refreshed & notification sent ✅");
                    await loadNotifications();
                  } catch (err: any) {
                    toast.error(err?.message || "فشل تحديث الكاش");
                  } finally {
                    setLoading(false);
                  }
                }}
              >
                <RefreshCw className="w-3.5 h-3.5" />
                {lang === "ar" ? "تحديث كاش السيرفر وإشعار الكل" : "Refresh Server Cache & Notify All"}
              </Button>
            </div>
            )}
          </form>
        </div>
      </motion.div>

      <motion.div initial={{ opacity: 0, x: -20 }} animate={{ opacity: 1, x: 0 }} className="lg:col-span-2">
        <h2 className="font-display font-semibold text-lg mb-4">{t("notif.history")}</h2>
        <div className="space-y-3">
          {notifications.length === 0 ? (
            <p className="text-center py-12 text-muted-foreground">{t("notif.noNotifications")}</p>
          ) : (
            notifications.map((notif, i) => (
              <motion.div key={notif.id} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.05 }} className="glass-card rounded-xl p-5">
                <div className="flex items-start justify-between">
                  <div className="flex-1">
                    <div className="flex items-center gap-2 mb-1">
                      <Bell className="w-4 h-4 text-primary" />
                      <h3 className="font-display font-semibold text-sm">{notif.title}</h3>
                    </div>
                    <p className="text-sm text-muted-foreground mb-2">{notif.message}</p>
                    <div className="flex items-center gap-3 text-xs text-muted-foreground">
                      <span className="flex items-center gap-1">
                        <Clock className="w-3 h-3" />
                        {safeFormatDate(notif.created_at, "dd MMM yyyy - HH:mm", { locale })}
                      </span>
                      <span className="px-2 py-0.5 rounded-full bg-secondary text-xs">
                        {notif.target_audience === "all" ? t("notif.everyone") : notif.target_audience}
                        {notif.target_year && ` - ${lang === "ar" ? "الصف" : "Year"} ${notif.target_year}`}
                      </span>
                    </div>
                    {notif.link && normalizeLink(notif.link) && (
                      <a
                        href={normalizeLink(notif.link)!}
                        target={normalizeLink(notif.link)!.startsWith("/") ? undefined : "_blank"}
                        rel={normalizeLink(notif.link)!.startsWith("/") ? undefined : "noopener noreferrer"}
                        className="text-xs text-primary hover:underline mt-1 inline-block break-all"
                      >
                        {notif.link}
                      </a>
                    )}
                  </div>
                  {isOwner && (
                    <button
                      type="button"
                      onClick={() => handleDeleteNotification(notif.id)}
                      title={lang === "ar" ? "حذف الإشعار" : "Delete notification"}
                      className="p-1.5 ms-2 rounded-lg text-muted-foreground hover:text-destructive hover:bg-destructive/10 transition-colors shrink-0"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                </div>
              </motion.div>
            ))
          )}
        </div>
      </motion.div>
    </div>
  );
};

export default NotificationManager;
