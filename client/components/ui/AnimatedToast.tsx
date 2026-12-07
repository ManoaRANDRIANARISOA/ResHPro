import React, { useCallback, useEffect, useId, useRef, useState } from "react";
import { Close, ErrorOutline, InfoOutlined, WarningAmber } from "@mui/icons-material";

export type AnimatedToastSeverity = "success" | "error" | "warning" | "info";

export interface AnimatedToastItem {
  id: string;
  title: string;
  description?: string;
  severity: AnimatedToastSeverity;
  duration?: number;
}

const SUPPORTS_POPOVER =
  typeof HTMLElement !== "undefined" &&
  Object.prototype.hasOwnProperty.call(HTMLElement.prototype, "popover");

function announceToast(message: string, liveRegionEl: HTMLDivElement | null) {
  const docAny = document as any;
  if (typeof docAny.ariaNotify === "function") {
    try {
      docAny.ariaNotify(message);
      return;
    } catch {
      // Fallback to ARIA live region below
    }
  }
  if (liveRegionEl) {
    liveRegionEl.textContent = "";
    window.requestAnimationFrame(() => {
      if (liveRegionEl) {
        liveRegionEl.textContent = message;
      }
    });
  }
}

const SEVERITY_STYLES: Record<
  AnimatedToastSeverity,
  {
    bg: string;
    border: string;
    titleColor: string;
    descColor: string;
    iconBg: string;
    iconColor: string;
    progressBg: string;
  }
> = {
  success: {
    bg: "#ffffff",
    border: "#86efac",
    titleColor: "#064e3b",
    descColor: "#047857",
    iconBg: "#dcfce7",
    iconColor: "#16a34a",
    progressBg: "linear-gradient(90deg, #16a34a, #10b981)",
  },
  error: {
    bg: "#ffffff",
    border: "#fca5a5",
    titleColor: "#7f1d1d",
    descColor: "#b91c1c",
    iconBg: "#fee2e2",
    iconColor: "#dc2626",
    progressBg: "linear-gradient(90deg, #dc2626, #ef4444)",
  },
  warning: {
    bg: "#ffffff",
    border: "#fde68a",
    titleColor: "#78350f",
    descColor: "#b45309",
    iconBg: "#fef3c7",
    iconColor: "#d97706",
    progressBg: "linear-gradient(90deg, #d97706, #f59e0b)",
  },
  info: {
    bg: "#ffffff",
    border: "#c7d2fe",
    titleColor: "#1e1b4b",
    descColor: "#4338ca",
    iconBg: "#eef2ff",
    iconColor: "#4f46e5",
    progressBg: "linear-gradient(90deg, #4f46e5, #6366f1)",
  },
};

function ToastItemCard({
  toast,
  onDismiss,
  onFocusRestore,
}: {
  toast: AnimatedToastItem;
  onDismiss: (id: string) => void;
  onFocusRestore: (dismissedId: string) => void;
}) {
  const popoverId = useId();
  const cardRef = useRef<HTMLDivElement | null>(null);
  const timerRef = useRef<number | null>(null);
  const remainingRef = useRef<number>(toast.duration ?? 4500);
  const startedAtRef = useRef<number>(Date.now());
  const pausedRef = useRef<boolean>(false);
  const [leaving, setLeaving] = useState(false);

  const triggerClose = useCallback(
    (fromKeyboardOrButton = false) => {
      if (timerRef.current) {
        window.clearTimeout(timerRef.current);
        timerRef.current = null;
      }
      const hadFocus = cardRef.current?.contains(document.activeElement);
      setLeaving(true);
      window.setTimeout(() => {
        const el = cardRef.current as any;
        if (SUPPORTS_POPOVER && el && typeof el.hidePopover === "function") {
          try {
            if (el.matches(":popover-open")) el.hidePopover();
          } catch {
            // Ignore if already closed
          }
        }
        onDismiss(toast.id);
        if (fromKeyboardOrButton && hadFocus) {
          onFocusRestore(toast.id);
        }
      }, 220);
    },
    [onDismiss, onFocusRestore, toast.id]
  );

  const scheduleTimer = useCallback(
    (ms: number) => {
      if (timerRef.current) window.clearTimeout(timerRef.current);
      if (ms <= 0) return;
      startedAtRef.current = Date.now();
      timerRef.current = window.setTimeout(() => {
        if (!pausedRef.current) {
          triggerClose(false);
        }
      }, ms);
    },
    [triggerClose]
  );

  useEffect(() => {
    const el = cardRef.current as any;
    if (SUPPORTS_POPOVER && el && typeof el.showPopover === "function") {
      try {
        if (!el.matches(":popover-open")) {
          el.showPopover();
        }
      } catch {
        // Fallback handled via class
      }
    }
    scheduleTimer(remainingRef.current);
    return () => {
      if (timerRef.current) window.clearTimeout(timerRef.current);
    };
  }, [scheduleTimer]);

  const pauseTimer = () => {
    if (pausedRef.current) return;
    pausedRef.current = true;
    const elapsed = Date.now() - startedAtRef.current;
    remainingRef.current = Math.max(400, remainingRef.current - elapsed);
    if (timerRef.current) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  };

  const resumeTimer = () => {
    if (!pausedRef.current) return;
    if (cardRef.current?.contains(document.activeElement)) return;
    pausedRef.current = false;
    scheduleTimer(remainingRef.current);
  };

  const style = SEVERITY_STYLES[toast.severity];
  const durationMs = toast.duration ?? 4500;

  return (
    <div
      ref={cardRef}
      id={popoverId}
      data-toast-id={toast.id}
      {...(SUPPORTS_POPOVER ? ({ popover: "manual" } as any) : {})}
      className={`reshpro-toast-card ${!SUPPORTS_POPOVER ? "reshpro-toast-open" : ""} ${leaving ? "reshpro-toast-leaving" : ""}`}
      onMouseEnter={pauseTimer}
      onMouseLeave={resumeTimer}
      onFocus={pauseTimer}
      onBlur={(e) => {
        if (!cardRef.current?.contains(e.relatedTarget as Node)) {
          resumeTimer();
        }
      }}
      style={
        {
          "--toast-duration": `${durationMs}ms`,
        } as React.CSSProperties
      }
    >
      <div
        style={{
          position: "relative",
          overflow: "hidden",
          minWidth: 290,
          maxWidth: 400,
          backgroundColor: style.bg,
          border: `1.5px solid ${style.border}`,
          borderRadius: 14,
          boxShadow:
            "0 14px 30px -8px rgba(15, 23, 42, 0.18), 0 4px 10px -2px rgba(15, 23, 42, 0.08)",
          padding: "12px 14px 14px",
          display: "flex",
          alignItems: "flex-start",
          gap: 12,
        }}
      >
        {/* Icon */}
        <div
          className="reshpro-toast-ring"
          style={{
            width: 36,
            height: 36,
            borderRadius: "50%",
            backgroundColor: style.iconBg,
            color: style.iconColor,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            flexShrink: 0,
            marginTop: 1,
          }}
        >
          {toast.severity === "success" ? (
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true">
              <path
                className="reshpro-toast-check-path"
                d="M5 13l4.5 4.5L19 7.5"
                stroke="currentColor"
                strokeWidth="2.8"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
          ) : toast.severity === "error" ? (
            <ErrorOutline sx={{ fontSize: 20 }} />
          ) : toast.severity === "warning" ? (
            <WarningAmber sx={{ fontSize: 20 }} />
          ) : (
            <InfoOutlined sx={{ fontSize: 20 }} />
          )}
        </div>

        {/* Content */}
        <div style={{ flex: 1, minWidth: 0 }}>
          <div
            style={{
              fontWeight: 800,
              fontSize: "0.9rem",
              lineHeight: 1.35,
              color: style.titleColor,
              wordBreak: "break-word",
            }}
          >
            {toast.title}
          </div>
          {toast.description && (
            <div
              style={{
                marginTop: 3,
                fontSize: "0.8rem",
                lineHeight: 1.4,
                color: style.descColor,
                fontWeight: 500,
                wordBreak: "break-word",
              }}
            >
              {toast.description}
            </div>
          )}
        </div>

        {/* Explicit Close Button */}
        <button
          type="button"
          aria-label="Fermer la notification"
          {...(SUPPORTS_POPOVER
            ? ({ popovertarget: popoverId, popovertargetaction: "hide" } as any)
            : {})}
          onClick={() => triggerClose(true)}
          style={{
            border: "none",
            background: "transparent",
            color: "#64748b",
            cursor: "pointer",
            padding: 4,
            borderRadius: 8,
            display: "inline-flex",
            alignItems: "center",
            justifyContent: "center",
            flexShrink: 0,
          }}
        >
          <Close sx={{ fontSize: 17 }} />
        </button>

        {/* Animated countdown bar */}
        <div
          className="reshpro-toast-progress"
          style={{
            position: "absolute",
            left: 0,
            right: 0,
            bottom: 0,
            height: 3.5,
            background: style.progressBg,
          }}
        />
      </div>
    </div>
  );
}

export function useAnimatedToast() {
  const [toasts, setToasts] = useState<AnimatedToastItem[]>([]);
  const regionRef = useRef<HTMLDivElement | null>(null);
  const liveRegionRef = useRef<HTMLDivElement | null>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);

  const showToast = useCallback(
    (item: Omit<AnimatedToastItem, "id">) => {
      if (document.activeElement instanceof HTMLElement && !regionRef.current?.contains(document.activeElement)) {
        previousFocusRef.current = document.activeElement;
      }
      const id = `toast_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
      setToasts((prev) => [...prev.slice(-3), { ...item, id }]);
      const announcement = item.description ? `${item.title}. ${item.description}` : item.title;
      announceToast(announcement, liveRegionRef.current);
      return id;
    },
    []
  );

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const handleFocusRestore = useCallback((dismissedId: string) => {
    window.requestAnimationFrame(() => {
      const remainingCloseBtn = regionRef.current?.querySelector<HTMLButtonElement>(
        `[data-toast-id]:not([data-toast-id="${dismissedId}"]) button`
      );
      if (remainingCloseBtn) {
        remainingCloseBtn.focus();
      } else if (previousFocusRef.current && document.contains(previousFocusRef.current)) {
        previousFocusRef.current.focus();
      }
    });
  }, []);

  const ToastContainer = (
    <>
      <span className="sr-only">Annonces de validation</span>
      <div
        ref={liveRegionRef}
        aria-live="polite"
        aria-atomic="true"
        className="sr-only"
      />
      <div
        ref={regionRef}
        role="region"
        aria-label="Notifications"
        className="reshpro-toast-region"
      >
        {toasts.map((t) => (
          <ToastItemCard
            key={t.id}
            toast={t}
            onDismiss={dismissToast}
            onFocusRestore={handleFocusRestore}
          />
        ))}
      </div>
    </>
  );

  return { showToast, dismissToast, ToastContainer };
}
