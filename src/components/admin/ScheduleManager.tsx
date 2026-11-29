import React, { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Button } from "@/components/ui/button";
import { CalendarDays, ExternalLink, Info } from "lucide-react";
import { useI18n } from "@/lib/i18n";
import {
  csScheduleData,
  cyberScheduleData,
  aiScheduleData,
  DAYS_ORDER,
  PERIODS_ORDER,
  type DeptSchedule,
} from "@/lib/schedule-data";

const DEPT_SCHEDULES: Record<"cs" | "cyber" | "ai", DeptSchedule> = {
  cs: csScheduleData,
  cyber: cyberScheduleData,
  ai: aiScheduleData,
};

export const ScheduleManager = () => {
  const { lang } = useI18n();
  const isAr = lang === "ar";
  const [selectedDept, setSelectedDept] = useState<"cs" | "cyber" | "ai">("cs");
  const [selectedLevel, setSelectedLevel] = useState("1");
  const [selectedSemester, setSelectedSemester] = useState("1");

  const semesterSchedules = useMemo(
    () => DEPT_SCHEDULES[selectedDept]?.[selectedLevel]?.[selectedSemester] || {},
    [selectedDept, selectedLevel, selectedSemester]
  );

  const sectionKeys = useMemo(
    () => Object.keys(semesterSchedules).sort((a, b) => Number(a) - Number(b)),
    [semesterSchedules]
  );

  const [selectedSection, setSelectedSection] = useState<string>("1");
  const effectiveSection = sectionKeys.includes(selectedSection)
    ? selectedSection
    : (sectionKeys[0] || "");
  const sectionSchedule = effectiveSection ? semesterSchedules[effectiveSection] : null;

  return (
    <div className="space-y-6">
      <Card className="glass-card border-border/60">
        <CardHeader className="flex flex-row items-center justify-between gap-3 flex-wrap">
          <CardTitle className="flex items-center gap-2 text-lg font-display">
            <CalendarDays className="w-5 h-5 text-primary" />
            {isAr ? "استعراض الجداول الدراسية المعتمدة" : "Registered Section Schedules"}
          </CardTitle>
          <Button asChild size="sm" variant="outline" className="gap-1.5 text-xs">
            <Link to="/schedule">
              <ExternalLink className="w-3.5 h-3.5" />
              {isAr ? "فتح صفحة الجداول للطلاب" : "Open Student Schedule Page"}
            </Link>
          </Button>
        </CardHeader>

        <CardContent className="space-y-5">
          <div className="p-3 rounded-xl bg-primary/[0.06] border border-primary/20 text-xs text-muted-foreground flex items-start gap-2">
            <Info className="w-4 h-4 text-primary shrink-0 mt-0.5" />
            <span>
              {isAr
                ? "الجداول المعروضة هنا هي الجداول الفعلية المدمجة في المنصة والتي يراها الطلاب في صفحة إنشاء الجدول. اختر القسم والفرقة والفصل والسكشن لمراجعتها بدقة."
                : "These are the live built-in schedules served to students on the Schedule Builder page. Select department, year, semester, and section to inspect."}
            </span>
          </div>

          <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
            <div className="space-y-1.5">
              <Label className="text-xs">{isAr ? "القسم" : "Department"}</Label>
              <Select value={selectedDept} onValueChange={(v) => setSelectedDept(v as "cs" | "cyber" | "ai")}>
                <SelectTrigger className="bg-secondary/50"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="cs">{isAr ? "علوم حاسب (CS)" : "CS"}</SelectItem>
                  <SelectItem value="cyber">{isAr ? "أمن سيبراني (Cyber)" : "Cyber Security"}</SelectItem>
                  <SelectItem value="ai">{isAr ? "ذكاء اصطناعي (AI)" : "AI"}</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs">{isAr ? "الفرقة" : "Year"}</Label>
              <Select value={selectedLevel} onValueChange={setSelectedLevel}>
                <SelectTrigger className="bg-secondary/50"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="1">{isAr ? "الفرقة الأولى" : "1st Year"}</SelectItem>
                  <SelectItem value="2">{isAr ? "الفرقة الثانية" : "2nd Year"}</SelectItem>
                  <SelectItem value="3">{isAr ? "الفرقة الثالثة" : "3rd Year"}</SelectItem>
                  <SelectItem value="4">{isAr ? "الفرقة الرابعة" : "4th Year"}</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs">{isAr ? "الفصل الدراسي" : "Semester"}</Label>
              <Select value={selectedSemester} onValueChange={setSelectedSemester}>
                <SelectTrigger className="bg-secondary/50"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="1">{isAr ? "الفصل الأول" : "Semester 1"}</SelectItem>
                  <SelectItem value="2">{isAr ? "الفصل الثاني" : "Semester 2"}</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs">{isAr ? "السكشن" : "Section"}</Label>
              <Select
                value={effectiveSection}
                onValueChange={setSelectedSection}
                disabled={sectionKeys.length === 0}
              >
                <SelectTrigger className="bg-secondary/50">
                  <SelectValue placeholder={isAr ? "لا توجد سكاشن" : "No sections"} />
                </SelectTrigger>
                <SelectContent>
                  {sectionKeys.map((sec) => (
                    <SelectItem key={sec} value={sec}>
                      {isAr ? `سكشن ${sec}` : `Section ${sec}`}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          {!sectionSchedule ? (
            <div className="p-8 rounded-xl bg-secondary/30 text-center text-sm text-muted-foreground">
              {isAr
                ? "لا توجد جداول مسجّلة حالياً لهذا القسم / الفرقة / الفصل الدراسي."
                : "No schedules are currently registered for this selection."}
            </div>
          ) : (
            <div className="overflow-x-auto rounded-xl border border-border/60">
              <table className="w-full text-xs">
                <thead>
                  <tr className="bg-secondary/60 border-b border-border/60">
                    <th className="p-2.5 text-start font-bold w-24">{isAr ? "اليوم" : "Day"}</th>
                    {PERIODS_ORDER.map((period) => (
                      <th key={period} className="p-2.5 text-start font-bold">
                        {period}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {DAYS_ORDER.map((day) => {
                    const dayEntries = sectionSchedule[day] || [];
                    return (
                      <tr key={day} className="border-b border-border/40 last:border-b-0">
                        <td className="p-2.5 font-bold bg-secondary/20 whitespace-nowrap">{day}</td>
                        {PERIODS_ORDER.map((period) => {
                          const cell = dayEntries.find((e) => e.period === period);
                          return (
                            <td key={period} className="p-2 align-top min-w-[140px]">
                              {cell ? (
                                <div className="p-2 rounded-lg bg-primary/[0.07] border border-primary/20 space-y-0.5">
                                  <p className="font-semibold text-foreground">{cell.subject}</p>
                                  {cell.instructor && (
                                    <p className="text-[11px] text-muted-foreground">{cell.instructor}</p>
                                  )}
                                  {cell.location && (
                                    <p className="text-[10px] text-primary font-medium">{cell.location}</p>
                                  )}
                                </div>
                              ) : (
                                <span className="text-muted-foreground/40">—</span>
                              )}
                            </td>
                          );
                        })}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
};
