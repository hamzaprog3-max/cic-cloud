import { motion } from "framer-motion";
import { useState, useEffect } from "react";
import { db } from "@/lib/store";
import { useI18n } from "@/lib/i18n";
import { useQuery } from "@tanstack/react-query";
import { ExternalLink } from "lucide-react";
import { normalizeLink } from "@/lib/utils";

const container = {
  hidden: { opacity: 0 },
  show: { opacity: 1, transition: { staggerChildren: 0.08 } },
};
const item = {
  hidden: { opacity: 0, y: 15 },
  show: { opacity: 1, y: 0 },
};

const LinksPage = () => {
  const { t } = useI18n();
  const [deptContext, setDeptContext] = useState<string | null>(() =>
    typeof localStorage !== "undefined" ? localStorage.getItem("cic_dept_context") : null
  );

  useEffect(() => {
    const onDeptChange = () => setDeptContext(localStorage.getItem("cic_dept_context"));
    window.addEventListener("cic-dept-change", onDeptChange);
    return () => window.removeEventListener("cic-dept-change", onDeptChange);
  }, []);
  
  const { data: allDepartments = [] } = useQuery({ queryKey: ["departments"], queryFn: db.getDepartments });
  
  const { data: links = [] } = useQuery({
    queryKey: ["links"],
    queryFn: () => db.getLinks(null), // Fetch all links
  });

  const filteredLinks = links.filter(link => {
    // If link has no department, it's global
    if (!link.department_id) return true;
    if (!deptContext || deptContext === "all") return true;
    
    const linkDept = allDepartments.find(d => d.id === link.department_id);
    if (linkDept) {
      const isCs = linkDept.name_en === "CS";
      if (deptContext === "cs") return isCs;
      if (deptContext === "ai_cyber") return linkDept.name_en !== "CS" && linkDept.name_en !== "Bachelor";
      if (deptContext === "bachelor") return linkDept.name_en === "Bachelor";
      return true;
    }
    return false;
  });

  return (
    <div className="min-h-screen pt-24 pb-12 px-4">
      <div className="container mx-auto max-w-3xl">
        <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }}>
          <h1 className="text-3xl font-display font-bold mb-2">{t("links.title")}</h1>
          <p className="text-muted-foreground mb-8">{t("links.subtitle")}</p>
        </motion.div>

        <motion.div variants={container} initial="hidden" animate="show" className="space-y-3">
          {filteredLinks.map(link => {
            const safeUrl = normalizeLink(link.url);
            if (!safeUrl) return null;
            return (
              <motion.a key={link.id} variants={item} href={safeUrl} target="_blank" rel="noopener noreferrer"
                whileHover={{ x: -4, scale: 1.01 }}
                className="glass-card rounded-xl p-5 flex items-center justify-between gap-4 group block">
                <div>
                  <h3 className="font-display font-semibold">{link.title}</h3>
                  {link.title_ar && <p className="text-sm text-muted-foreground">{link.title_ar}</p>}
                </div>
                <ExternalLink className="w-5 h-5 text-muted-foreground group-hover:text-primary transition-colors shrink-0" />
              </motion.a>
            );
          })}
        </motion.div>
      </div>
    </div>
  );
};

export default LinksPage;
