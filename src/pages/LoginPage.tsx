import { motion } from "framer-motion";
import { useState, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { auth } from "@/lib/store";
import { useI18n } from "@/lib/i18n";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Lock, User, Eye, EyeOff } from "lucide-react";
import { toast } from "sonner";

const LoginPage = () => {
  const { t } = useI18n();
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");
  const navigate = useNavigate();

  // If already logged in with a valid session, go straight to /admin
  useEffect(() => {
    let cancelled = false;
    if (auth.isLoggedIn()) {
      auth.hasValidSession().then((ok) => {
        if (ok && !cancelled) navigate("/admin", { replace: true });
      });
    }
    return () => { cancelled = true; };
  }, [navigate]);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!username.trim() || !password.trim()) {
      setErrorMsg("يرجى إدخال اسم المستخدم وكلمة المرور");
      return;
    }
    setLoading(true);
    setErrorMsg("");
    const result = await auth.login(username.trim(), password);
    setLoading(false);
    if (result.success) {
      toast.success(t("login.welcome"));
      navigate("/admin", { replace: true });
    } else {
      const err = result.error || t("login.error");
      setErrorMsg(err);
      toast.error(err);
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center px-4">
      <motion.div initial={{ opacity: 0, scale: 0.95 }} animate={{ opacity: 1, scale: 1 }}
        className="glass-card rounded-2xl p-8 w-full max-w-sm">
        <div className="text-center mb-6">
          <div className="w-14 h-14 rounded-2xl bg-primary/10 flex items-center justify-center mx-auto mb-4">
            <Lock className="w-6 h-6 text-primary" />
          </div>
          <h1 className="font-display font-bold text-xl">{t("login.title")}</h1>
          <p className="text-sm text-muted-foreground mt-1">{t("login.subtitle")}</p>
        </div>

        <form onSubmit={handleLogin} className="space-y-4">
          <div className="relative">
            <User className="absolute start-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
            <Input placeholder={t("login.username")} value={username} onChange={e => { setUsername(e.target.value); setErrorMsg(""); }} className="bg-secondary/50 ps-10" autoComplete="username" />
          </div>
          <div className="relative">
            <Lock className="absolute start-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
            <Input type={showPassword ? "text" : "password"} placeholder={t("login.password")} value={password} onChange={e => { setPassword(e.target.value); setErrorMsg(""); }} className="bg-secondary/50 ps-10 pe-10" autoComplete="current-password" />
            <button
              type="button"
              onClick={() => setShowPassword(v => !v)}
              className="absolute end-2.5 top-1/2 -translate-y-1/2 p-1 text-muted-foreground hover:text-foreground transition-colors"
              aria-label="toggle password visibility"
            >
              {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
            </button>
          </div>
          {errorMsg && (
            <p className="text-sm text-destructive bg-destructive/10 rounded-lg px-3 py-2 text-center">
              {errorMsg}
            </p>
          )}
          <Button type="submit" className="w-full" disabled={loading}>
            {loading ? t("login.loading") : t("login.submit")}
          </Button>
        </form>
      </motion.div>
    </div>
  );
};

export default LoginPage;
