import type { LucideIcon } from "lucide-react";

export interface ViewCardTab<K extends string> {
  key: K;
  label: string;
  description: string;
  icon: LucideIcon;
  chip?: string | null;
}

/** 아이콘·설명·핵심 수치가 들어간 카드형 화면 전환 탭 */
export default function ViewCardTabs<K extends string>({
  tabs,
  active,
  onChange,
  ariaLabel,
}: {
  tabs: ViewCardTab<K>[];
  active: K;
  onChange: (key: K) => void;
  ariaLabel: string;
}) {
  const columns = tabs.length >= 3 ? "sm:grid-cols-3" : "sm:grid-cols-2";

  return (
    <nav aria-label={ariaLabel} className={`grid gap-3 ${columns}`}>
      {tabs.map((tab) => {
        const isActive = active === tab.key;
        const Icon = tab.icon;
        return (
          <button
            key={tab.key}
            type="button"
            aria-pressed={isActive}
            onClick={() => onChange(tab.key)}
            className={`relative flex items-center gap-4 rounded-xl border-2 px-5 py-4 text-left transition-all ${
              isActive
                ? "border-primary bg-gradient-to-b from-primary/10 to-card shadow-md shadow-primary/15"
                : "border-border bg-card hover:border-primary/40 hover:bg-muted/30"
            }`}
          >
            <span
              className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl ${
                isActive ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground"
              }`}
            >
              <Icon size={21} />
            </span>
            <span className="min-w-0 flex-1">
              <span className={`block text-[17px] font-extrabold ${isActive ? "text-primary" : "text-foreground"}`}>
                {tab.label}
              </span>
              <span className="mt-0.5 block truncate text-xs text-muted-foreground sm:text-[13px]">
                {tab.description}
              </span>
            </span>
            {tab.chip && (
              <span
                className={`shrink-0 rounded-full px-2.5 py-1 text-xs font-bold ${
                  isActive ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground"
                }`}
              >
                {tab.chip}
              </span>
            )}
            {isActive && (
              <span
                aria-hidden="true"
                className="absolute -bottom-[9px] left-1/2 hidden h-4 w-4 -translate-x-1/2 rotate-45 border-b-2 border-r-2 border-primary bg-card sm:block"
              />
            )}
          </button>
        );
      })}
    </nav>
  );
}
