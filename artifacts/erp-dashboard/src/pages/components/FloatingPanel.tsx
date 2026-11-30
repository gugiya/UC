import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { GripHorizontal, X } from "lucide-react";

/**
 * 화면을 가리지 않는 이동형 레이어 팝업.
 * 상단 제목줄을 마우스로 끌어 옮길 수 있고, 뒤쪽 페이지는 그대로 스크롤·조작할 수 있습니다.
 */
export default function FloatingPanel({
  open,
  onClose,
  title,
  subtitle,
  width = 1100,
  children,
}: {
  open: boolean;
  onClose: () => void;
  title: ReactNode;
  subtitle?: ReactNode;
  width?: number;
  children: ReactNode;
}) {
  const panelRef = useRef<HTMLDivElement>(null);
  const drag = useRef<{ startX: number; startY: number; originX: number; originY: number } | null>(null);
  const [position, setPosition] = useState<{ x: number; y: number } | null>(null);

  // 열릴 때마다 화면 가운데 위쪽에 배치
  useEffect(() => {
    if (!open) {
      setPosition(null);
      return;
    }
    const panelWidth = Math.min(width, window.innerWidth - 32);
    setPosition({
      x: Math.max(16, (window.innerWidth - panelWidth) / 2),
      y: Math.max(16, window.innerHeight * 0.08),
    });
  }, [open, width]);

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open || !position) return null;

  function clamp(x: number, y: number) {
    const panel = panelRef.current;
    const w = panel?.offsetWidth ?? width;
    // 제목줄이 항상 화면 안에 남도록 제한
    return {
      x: Math.min(Math.max(x, 80 - w), window.innerWidth - 80),
      y: Math.min(Math.max(y, 0), window.innerHeight - 56),
    };
  }

  function onPointerDown(event: ReactPointerEvent<HTMLDivElement>) {
    if ((event.target as HTMLElement).closest("button")) return;
    if (!position) return;
    drag.current = { startX: event.clientX, startY: event.clientY, originX: position.x, originY: position.y };
    event.currentTarget.setPointerCapture(event.pointerId);
  }

  function onPointerMove(event: ReactPointerEvent<HTMLDivElement>) {
    if (!drag.current) return;
    const { startX, startY, originX, originY } = drag.current;
    setPosition(clamp(originX + event.clientX - startX, originY + event.clientY - startY));
  }

  function onPointerUp(event: ReactPointerEvent<HTMLDivElement>) {
    drag.current = null;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
  }

  return createPortal(
    <div
      ref={panelRef}
      role="dialog"
      aria-modal="false"
      className="fixed z-50 flex max-h-[85vh] flex-col overflow-hidden rounded-xl border bg-card text-card-foreground shadow-2xl ring-1 ring-black/5"
      style={{ left: position.x, top: position.y, width: `min(${width}px, calc(100vw - 32px))` }}
    >
      <div
        className="flex cursor-move select-none items-start justify-between gap-3 border-b bg-muted/40 px-5 py-3.5 touch-none"
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        title="끌어서 이동"
      >
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <GripHorizontal size={16} className="shrink-0 text-muted-foreground" />
            <h2 className="truncate font-semibold">{title}</h2>
          </div>
          {subtitle && <p className="mt-1 pl-6 text-sm text-muted-foreground">{subtitle}</p>}
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="닫기"
          className="rounded-md p-1.5 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
        >
          <X size={18} />
        </button>
      </div>
      <div className="overflow-y-auto">{children}</div>
    </div>,
    document.body,
  );
}
