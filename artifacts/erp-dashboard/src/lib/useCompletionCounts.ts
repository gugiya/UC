import { useMemo } from "react";
import { getGetProjectsQueryKey, useGetProjects } from "@workspace/api-client-react";
import { useDashboardDepartment } from "./dashboardDepartment";

interface CompletionCounts {
  construction: number;
  personal: number;
  unknown: number;
}

export function useCompletionCounts(
  week: string,
  { enabled = true, product, region }: { enabled?: boolean; product?: string; region?: string } = {},
) {
  const { request } = useDashboardDepartment();
  const params = { week, status: "완료" };
  const { data: projects } = useGetProjects(params, {
    request,
    query: {
      enabled: Boolean(week) && enabled,
      queryKey: [...getGetProjectsQueryKey(params), request.headers ?? {}],
    },
  });

  return useMemo(() => {
    if (!projects) return undefined;

    const total: CompletionCounts = { construction: 0, personal: 0, unknown: 0 };
    const byPerson = new Map<string, CompletionCounts>();

    for (const project of projects) {
      if (product && project.product !== product) continue;
      if (region && project.region !== region) continue;

      const category = !project.constructionStatus
        ? "unknown"
        : project.constructionStatus === "완료" ? "construction" : "personal";
      const counts = byPerson.get(project.person) ?? { construction: 0, personal: 0, unknown: 0 };
      counts[category]++;
      total[category]++;
      byPerson.set(project.person, counts);
    }

    return { total, byPerson };
  }, [projects, product, region]);
}
