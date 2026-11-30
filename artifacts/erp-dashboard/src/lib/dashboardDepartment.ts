import { useMemo } from "react";
import { useUcAccess } from "./UcAccess";

export function useDashboardDepartment() {
 const access = useUcAccess();
 const requested = new URLSearchParams(window.location.search).get("department") ?? "";
 const department = (access?.canSelectDepartment ?? access?.role === "admin") && access.departments.includes(requested) ? requested : "";
 const request = useMemo<RequestInit>(() => department ? { headers: { "X-UC-Department": encodeURIComponent(department) } } : {}, [department]);
 return { department, request };
}
