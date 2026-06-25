import React, { useState } from "react";
import { useAdminSheetAccess } from "@workspace/api-client-react";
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
import { ShieldCheck, Loader2, ExternalLink } from "lucide-react";

interface AdminAccessDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export default function AdminAccessDialog({ open, onOpenChange }: AdminAccessDialogProps) {
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);

  const { mutate, isPending } = useAdminSheetAccess();

  function reset() {
    setPassword("");
    setError(null);
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!password.trim() || isPending) return;
    setError(null);
    mutate(
      { data: { password } },
      {
        onSuccess: (result) => {
          window.open(result.url, "_blank", "noopener,noreferrer");
          reset();
          onOpenChange(false);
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
            비밀번호를 입력하면 원본데이터(구글시트)가 새 탭에서 열립니다.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-4">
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
              원본데이터 열기
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
