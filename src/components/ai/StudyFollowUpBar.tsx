import React from "react";
import { Button } from "@/components/ui/button";
import { Sparkles, Lightbulb, HelpCircle, Layers } from "lucide-react";
import { getQuickFollowUpActions } from "@/lib/ai-study";
import { playClickSfx } from "@/hooks/use-sfx";

interface StudyFollowUpBarProps {
  lang: "ar" | "en";
  variant?: "default" | "plan";
  disabled?: boolean;
  onSelectPrompt: (prompt: string) => void;
  compact?: boolean;
  title?: string;
}

const ACTION_ICONS = {
  deeper: Layers,
  simpler: Sparkles,
  example: Lightbulb,
  quiz_me: HelpCircle,
};

export const StudyFollowUpBar: React.FC<StudyFollowUpBarProps> = ({
  lang,
  variant = "default",
  disabled = false,
  onSelectPrompt,
  compact = false,
  title,
}) => {
  const actions = getQuickFollowUpActions(variant);

  return (
    <div
      className={
        compact
          ? "flex flex-wrap items-center gap-1.5"
          : "p-3.5 rounded-xl bg-secondary/40 border border-border/50 space-y-2"
      }
    >
      {!compact && (
        <p className="text-[11px] font-semibold text-muted-foreground flex items-center gap-1.5">
          <Sparkles className="w-3.5 h-3.5 text-primary" />
          <span>
            {title ||
              (lang === "ar"
                ? "متابعة سريعة مع الذكاء الاصطناعي على هذه النتيجة:"
                : "Quick AI follow-ups on this result:")}
          </span>
        </p>
      )}
      <div className="flex flex-wrap items-center gap-1.5">
        {actions.map((action) => {
          const Icon = ACTION_ICONS[action.id];
          return (
            <Button
              key={action.id}
              type="button"
              size="sm"
              variant="outline"
              disabled={disabled}
              onClick={() => {
                playClickSfx();
                onSelectPrompt(action.prompt);
              }}
              className="h-7 text-xs gap-1.5 bg-background/80 hover:bg-primary/10 hover:text-primary hover:border-primary/40 border-border/60 transition-all"
            >
              <Icon className="w-3.5 h-3.5 text-primary" />
              <span>{lang === "ar" ? action.labelAr : action.labelEn}</span>
            </Button>
          );
        })}
      </div>
    </div>
  );
};
