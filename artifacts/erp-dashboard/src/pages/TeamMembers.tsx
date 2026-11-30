import UcPermissions from "./components/UcPermissions";
import { useEffect, useState, type FormEvent } from "react";
import { Link } from "wouter";
import { ArrowLeft, Users, Loader2, Pencil, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from "@/components/ui/dialog";


type Member = { id: number; name: string; department: string; isExcluded: boolean };
const endpoint = `${import.meta.env.BASE_URL}api/admin/team-members`;

export default function TeamMembers() {
  const [verified, setVerified] = useState(false);
  const [checking, setChecking] = useState(true);
  const [identity, setIdentity] = useState<{ displayName: string; groupwareId: string } | null>(null);
  const [accessError, setAccessError] = useState("");
  const [loginUrl, setLoginUrl] = useState("");
  const [password, setPassword] = useState("");
  const [verifying, setVerifying] = useState(false);
  const [members, setMembers] = useState<Member[]>([]);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [name, setName] = useState("");
  const [department, setDepartment] = useState("");
  const [isExcluded, setIsExcluded] = useState(false);
  const [editing, setEditing] = useState<number | null>(null);
  const [deleting, setDeleting] = useState<Member | null>(null);
  const [search, setSearch] = useState("");

  async function request(path = "", init: RequestInit = {}) {
    const response = await fetch(endpoint + path, { ...init, credentials: "same-origin", headers: { "Content-Type": "application/json" } });
    if (!response.ok) {
      const data = await response.json().catch(() => ({}));
      if (["AUTH_REQUIRED", "ACCESS_DENIED", "PASSWORD_CHANGE_REQUIRED", "REAUTH_REQUIRED"].includes(data.code)) {
        setVerified(false); setMembers([]); setPassword(""); setDeleting(null);
        setAccessError(data.error ?? "다시 인증해주세요.");
        setLoginUrl(data.loginUrl ?? "");
        if (data.code !== "REAUTH_REQUIRED") setIdentity(null);
      }
      throw new Error(data.error ?? "요청을 처리하지 못했습니다. 다시 시도해주세요.");
    }
    return response.status === 204 ? null : response.json();
  }
  async function load() {
    setLoading(true); setError("");
    try { setMembers(await request()); }
    catch (err) { setError((err as Error).message); }
    finally { setLoading(false); }
  }
  async function checkAccess() {
    setChecking(true); setAccessError(""); setLoginUrl("");
    try {
      const access = await request("/access");
      setIdentity(access.user); setVerified(access.verified);
    } catch (err) { setAccessError((err as Error).message); }
    finally { setChecking(false); }
  }
  async function verify(event: FormEvent) {
    event.preventDefault();
    if (verifying || !password) return;
    setVerifying(true); setAccessError("");
    try { await request("/access", { method: "POST", body: JSON.stringify({ password }) }); setVerified(true); setError(""); }
    catch (err) { setAccessError((err as Error).message); }
    finally { setPassword(""); setVerifying(false); }
  }
  useEffect(() => { sessionStorage.removeItem("uc-admin-token"); void checkAccess(); }, []);
  useEffect(() => { if (verified) void load(); }, [verified]);
  function resetForm() { setEditing(null); setName(""); setDepartment(""); setIsExcluded(false); }
  async function save(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    setBusy(true); setError(""); setMessage("");
    try {
      const saved: Member = await request(editing === null ? "" : `/${editing}`, { method: editing === null ? "POST" : "PUT", body: JSON.stringify({ name, department, isExcluded }) });
      setMembers(previous => [...previous.filter(member => member.id !== saved.id), saved]);
      setMessage(editing === null ? "팀원을 등록했습니다." : "팀원 정보를 수정했습니다."); resetForm();
    } catch (err) { setError((err as Error).message); }
    finally { setBusy(false); }
  }
  async function remove() {
    if (!deleting || busy) return;
    setBusy(true); setError(""); setMessage("");
    try {
      await request(`/${deleting.id}`, { method: "DELETE" });
      setMembers(previous => previous.filter(member => member.id !== deleting.id));
      if (editing === deleting.id) resetForm();
      setDeleting(null); setMessage("팀원을 삭제했습니다.");
    } catch (err) { setError((err as Error).message); setDeleting(null); }
    finally { setBusy(false); }
  }
  const visible = members.filter(member => `${member.name} ${member.department}`.toLocaleLowerCase().includes(search.trim().toLocaleLowerCase())).sort((a, b) => a.department.localeCompare(b.department, "ko") || a.name.localeCompare(b.name, "ko"));
  return <div className="min-h-screen bg-background">
    <header className="border-b bg-card"><div className="mx-auto max-w-5xl px-4 py-4 flex flex-wrap items-center justify-between gap-3">
      <h1 className="text-xl font-bold flex items-center gap-2"><Users className="text-primary" size={22} />팀원 관리</h1>
      <Button variant="outline" asChild><Link href="/"><ArrowLeft size={16} className="mr-2" />구축현황으로</Link></Button>
    </div></header>
    <main className="mx-auto max-w-5xl px-4 py-8 space-y-6">
      <p className="text-sm text-muted-foreground">관리할 팀원의 성명과 부서명을 등록하세요. 등록한 정보는 DB에 저장됩니다.</p>
      {checking ? <p role="status">로그인 및 권한 확인 중…</p> : !verified ? <section className="mx-auto max-w-md rounded-xl border bg-card p-6 space-y-4">
        <h2 className="font-semibold">팀원 관리 접근 확인</h2>
        {identity && <><p className="text-sm text-muted-foreground">{identity.displayName} ({identity.groupwareId}) 님의 로그인 비밀번호를 다시 입력해주세요. 확인 후 15분간 팀원 관리를 이용할 수 있습니다.</p>
        <form onSubmit={verify} className="space-y-4"><div className="space-y-2"><Label htmlFor="current-login-password">현재 로그인 비밀번호</Label><Input id="current-login-password" type="password" autoComplete="current-password" autoFocus required maxLength={512} value={password} onChange={event => setPassword(event.target.value)} disabled={verifying} /></div><Button type="submit" className="w-full" disabled={verifying || !password}>{verifying ? "확인 중…" : "비밀번호 확인 후 접속"}</Button></form></>}
        {accessError && <p role="alert" className="text-sm text-destructive">{accessError}</p>}
        {loginUrl && <Button asChild><a href={loginUrl}>인증센터에서 로그인</a></Button>}
        {!identity && <Button variant="outline" onClick={checkAccess}>로그인·권한 다시 확인</Button>}
      </section> : <>
        <UcPermissions onAccessError={() => { setVerified(false); void checkAccess(); }} />
        <section className="rounded-xl border bg-card p-5 space-y-4">
          <h2 className="font-semibold">{editing === null ? "팀원 등록" : "팀원 수정"}</h2>
          <form onSubmit={save} className="flex flex-col sm:flex-row gap-4 sm:items-end">
            <div className="flex-1 space-y-2"><Label htmlFor="member-name">성명</Label><Input id="member-name" value={name} onChange={e => setName(e.target.value)} placeholder="예: 홍길동" maxLength={100} required disabled={busy} /></div>
            <div className="flex-1 space-y-2"><Label htmlFor="member-department">부서명</Label><Input id="member-department" value={department} onChange={e => setDepartment(e.target.value)} placeholder="예: 구축1팀" maxLength={100} required disabled={busy} list="departments" /><datalist id="departments">{[...new Set(members.map(member => member.department))].sort().map(value => <option key={value} value={value} />)}</datalist></div>
            <Button type="submit" disabled={busy || !name.trim() || !department.trim()}>{busy && <Loader2 size={16} className="mr-2 animate-spin" />}{editing === null ? "등록" : "저장"}</Button>
            {editing !== null && <Button type="button" variant="outline" onClick={resetForm} disabled={busy}>취소</Button>}
          </form>
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={isExcluded} onChange={event => setIsExcluded(event.target.checked)} disabled={busy} className="h-4 w-4 accent-primary" />대시보드·CAPA 적용 제외</label>
          <p className="text-xs text-muted-foreground">적용 제외 후 저장하면 해당 성명의 인원이 모든 주차의 목록과 집계에서 제외됩니다. 원본 데이터는 보존되며 체크를 해제하면 다시 포함됩니다. 현재 데이터는 성명으로 연결되므로 동명이인은 함께 적용됩니다.</p>
        </section>
        {message && <p role="status" className="text-sm text-primary">{message}</p>}
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
        <section className="rounded-xl border bg-card overflow-hidden">
          <div className="p-5 flex flex-wrap items-center justify-between gap-3"><h2 className="font-semibold">등록된 팀원 <span className="text-muted-foreground">{members.length}명</span></h2><Input aria-label="성명 또는 부서명 검색" placeholder="성명 또는 부서명 검색" value={search} onChange={e => setSearch(e.target.value)} className="sm:max-w-xs" /></div>
          {loading ? <p role="status" className="p-8 text-center text-muted-foreground">불러오는 중…</p> : <div className="overflow-x-auto"><table className="w-full text-sm"><thead className="bg-muted/50 border-y"><tr><th className="px-5 py-3 text-left">성명</th><th className="px-5 py-3 text-left">부서명</th><th className="px-5 py-3 text-left">적용 여부</th><th className="px-5 py-3 text-right">관리</th></tr></thead><tbody>
            {visible.map(member => <tr key={member.id} className="border-b last:border-0"><td className="px-5 py-4 font-medium">{member.name}</td><td className="px-5 py-4">{member.department}</td><td className="px-5 py-4 whitespace-nowrap"><span className={member.isExcluded ? "text-muted-foreground" : "text-primary"}>{member.isExcluded ? "적용 제외" : "적용"}</span></td><td className="px-5 py-3"><div className="flex justify-end gap-2"><Button size="sm" variant="outline" disabled={busy} aria-label={`${member.name} 수정`} onClick={() => { setEditing(member.id); setName(member.name); setDepartment(member.department); setIsExcluded(member.isExcluded); setMessage(""); setError(""); document.getElementById("member-name")?.focus(); }}><Pencil size={14} className="mr-1" />수정</Button><Button size="sm" variant="outline" disabled={busy} aria-label={`${member.name} 삭제`} onClick={() => setDeleting(member)}><Trash2 size={14} className="mr-1" />삭제</Button></div></td></tr>)}
            {!visible.length && <tr><td colSpan={4} className="p-8 text-center text-muted-foreground">{search ? "검색 결과가 없습니다." : "등록된 팀원이 없습니다. 성명과 부서명을 입력해 등록해주세요."}</td></tr>}
          </tbody></table></div>}
          {!loading && error && <div className="px-5 pb-4"><Button variant="outline" size="sm" onClick={load}>목록 다시 불러오기</Button></div>}
        </section>
      </>}
    </main>
    <Dialog open={!!deleting} onOpenChange={open => { if (!open && !busy) setDeleting(null); }}><DialogContent><DialogHeader><DialogTitle>팀원 삭제</DialogTitle><DialogDescription>{deleting?.department} · {deleting?.name} 님을 관리 목록에서 삭제하시겠습니까?</DialogDescription></DialogHeader><DialogFooter><Button variant="outline" disabled={busy} onClick={() => setDeleting(null)}>취소</Button><Button variant="destructive" disabled={busy} onClick={remove}>삭제</Button></DialogFooter></DialogContent></Dialog>
  </div>;
}
