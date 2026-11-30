import React, { useState, useEffect } from "react";
import { useAdminSheetAccess, syncProjects, type AdminAccessResult } from "@workspace/api-client-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ShieldCheck, Loader2, ExternalLink, RefreshCw } from "lucide-react";

interface AdminAccessDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSynced: (week: string) => void;
}

export default function AdminAccessDialog({ open, onOpenChange, onSynced }: AdminAccessDialogProps) {
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);

  const [session, setSession] = useState<AdminAccessResult | null>(null);
  const [syncing, setSyncing] = useState(false);
  const [targetCount, setTargetCount] = useState<number | null>(null);
  useEffect(() => {
    if(!open) return;
    let active=true;
    setTargetCount(null);
    fetch("/api/admin/sync-targets",{credentials:"same-origin"}).then(response=>response.ok?response.json():null).then(data=>{if(active && data)setTargetCount(data.count);}).catch(()=>{});
    return ()=>{active=false;};
  },[open]);
  const [message, setMessage] = useState<string | null>(null);

  async function handleSync() {
    if (!session || syncing) return;
    setSyncing(true);
    setError(null);
    setMessage(null);
    try {
      const result = await syncProjects({ headers: { Authorization: `Bearer ${session.token}` } });
      const parts = [`${result.week}: ${result.syncedMembers ?? 0}명, 프로젝트 ${result.count}건 추가`];
      if(result.existingMembers) parts.push(`기존 ${result.existingMembers}명 데이터 유지`);
      if(result.missingMembers?.length) parts.push(`개인 시트 없음: ${result.missingMembers.join(", ")}`);
      if(result.emptyMembers?.length) parts.push(`프로젝트 없음: ${result.emptyMembers.join(", ")}`);
      setMessage(parts.join(" · "));
      if(typeof result.totalMembers === "number") setTargetCount(result.totalMembers);
      onSynced(result.week);
    } catch (err) {
      const failure = err as { status?: number; data?: { error?: string } };
      setError(failure.data?.error ?? "동기화에 실패했습니다. 잠시 후 다시 시도해주세요.");
      if (failure.status === 401) setSession(null);
    } finally {
      setSyncing(false);
    }
  }

  const { mutate, isPending } = useAdminSheetAccess();

  function reset() {
    setPassword("");
    setError(null);
    setSession(null);
    setMessage(null);
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!password.trim() || isPending) return;
    setError(null);
    mutate(
      { data: { password } },
      {
        onSuccess: (result) => {
          setSession(result);
          setPassword("");
        },
        onError: (err) => {
          const status = (err as { status?: number })?.status;
          if (status === 401) {
            setError("비밀번호가 일치하지 않습니다.");
          } else if (status === 429) {
            setError("시도 횟수를 초과했습니다. 잠시 후 다시 시도해주세요.");
          } else if (status === 400) {
            setError("비밀번호를 입력해주세요.");
          } else {
            setError("일시적인 오류가 발생했습니다. 잠시 후 다시 시도해주세요.");
          }
          setPassword("");
        },
      }
    );
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        if (syncing || isPending) return;
        if (!o) reset();
        onOpenChange(o);
      }}
    >
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <ShieldCheck size={18} className="text-primary" />
            관리자 모드
          </DialogTitle>
          <DialogDescription>
            {session ? "이번 주 데이터를 동기화하거나 원본데이터를 직접 수정할 수 있습니다." : "관리자 비밀번호를 입력해주세요."}
          </DialogDescription>
        </DialogHeader>

        {session ? (
          <div className="space-y-4">
            <p className="text-sm text-muted-foreground">팀원 관리에 등록된 전체 직원{targetCount === null ? "" : ` ${targetCount}명`}의 개인 프로젝트 리스트를 확인합니다. 이번 주에 이미 가져온 직원의 데이터는 유지하고, 아직 가져오지 않은 직원만 추가합니다. 개인 시트가 없거나 프로젝트가 없는 직원은 결과에 표시됩니다. 적용 제외 직원도 원본은 가져오되 대시보드·CAPA에서는 제외합니다.</p>
            <div className="flex flex-wrap gap-2">
              <Button onClick={handleSync} disabled={syncing} className="gap-1.5">
                {syncing ? <Loader2 size={16} className="animate-spin" /> : <RefreshCw size={16} />}
                {syncing ? "동기화 중…" : "데이터 동기화"}
              </Button>
              <Button variant="outline" asChild>
                <a href={session.url} target="_blank" rel="noopener noreferrer"><ExternalLink size={16} className="mr-1.5" />원본데이터보기</a>
              </Button>
            </div>
            {message && <p role="status" className="text-sm text-primary">{message}</p>}
            {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
          </div>
        ) : <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="admin-password">비밀번호</Label>
            <Input
              id="admin-password"
              type="password"
              autoFocus
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="관리자 비밀번호"
              aria-invalid={!!error}
            />
            {error && <p className="text-sm text-destructive">{error}</p>}
          </div>

          <DialogFooter>
            <Button type="submit" disabled={isPending || !password.trim()} className="gap-1.5">
              {isPending ? (
                <Loader2 size={16} className="animate-spin" />
              ) : (
                <ExternalLink size={16} />
              )}
              관리자 인증
            </Button>
          </DialogFooter>
        </form>}
      </DialogContent>
    </Dialog>
  );
}
