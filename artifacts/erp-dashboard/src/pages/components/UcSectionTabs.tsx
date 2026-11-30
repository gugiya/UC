import { Link } from "wouter";
import { Gauge, LayoutDashboard } from "lucide-react";

export type UcSection = "build" | "capa";

/** 구축현황 ↔ 업무 CAPA 전환 링크 (부서·주차 조건 유지) */
export function sectionHref(
  section: UcSection,
  options: { week?: string; department?: string },
): string {
  const params = new URLSearchParams();
  if (options.week) params.set("week", options.week);
  if (options.department) params.set("department", options.department);
  const query = params.toString();
  return `${section === "build" ? "/" : "/capa"}${query ? `?${query}` : ""}`;
}

export default function UcSectionTabs({
  active,
  title,
  week,
  department,
  buildBadge,
  capaBadge,
}: {
  active: UcSection;
  title: string;
  week?: string;
  department?: string;
  buildBadge?: string | null;
  capaBadge?: string | null;
}) {
  const tabs: Array<{
    key: UcSection;
    label: string;
    icon: typeof Gauge;
    badge?: string | null;
    badgeClass: string;
  }> = [
    { key: "build", label: "구축현황", icon: LayoutDashboard, badge: buildBadge, badgeClass: "bg-blue-100 text-blue-700" },
    { key: "capa", label: "업무 CAPA", icon: Gauge, badge: capaBadge, badgeClass: "bg-rose-100 text-rose-700" },
  ];

  return (
    <div className="flex min-w-0 flex-wrap items-end gap-x-6 gap-y-1">
      <div className="flex items-center gap-3 pb-2.5">
        <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-primary/10 text-primary">
          <LayoutDashboard size={19} strokeWidth={2.5} />
        </div>
        <h1 className="text-xl font-bold tracking-tight text-foreground">{title}</h1>
      </div>

      <nav aria-label="화면 전환" className="flex items-end gap-1">
        {tabs.map((tab) => {
          const isActive = tab.key === active;
          const Icon = tab.icon;
          const className = `flex items-center gap-2 border-b-[3px] px-4 pb-2.5 pt-2 text-base font-bold transition-colors ${
            isActive
              ? "border-primary text-primary"
              : "border-transparent text-muted-foreground hover:text-foreground"
          }`;
          const content = (
            <>
              <span
                className={`flex h-6 w-6 items-center justify-center rounded-md ${
                  isActive ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground"
                }`}
              >
                <Icon size={14} strokeWidth={2.5} />
              </span>
              {tab.label}
              {tab.badge && (
                <span className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${tab.badgeClass}`}>
                  {tab.badge}
                </span>
              )}
            </>
          );

          return isActive ? (
            <span key={tab.key} aria-current="page" className={className}>
              {content}
            </span>
          ) : (
            <Link key={tab.key} href={sectionHref(tab.key, { week, department })} className={className}>
              {content}
            </Link>
          );
        })}
      </nav>
    </div>
  );
}
