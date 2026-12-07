"use client";

import { cn } from "@/lib/cn";
import { useTranslations } from "next-intl";
import { cva, type VariantProps } from "class-variance-authority";
import { Check, ChevronDown, Loader2, X } from "lucide-react";
import { createContext, useContext, useEffect, useId, useLayoutEffect, useRef, useState, type ButtonHTMLAttributes, type CSSProperties, type ReactNode, type RefObject } from "react";
import { createPortal } from "react-dom";

const buttonStyles = cva(
  "tap inline-flex items-center justify-center gap-2 rounded-control font-semibold transition-colors duration-150 ease-out focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:pointer-events-none",
  {
    variants: {
      variant: {
        primary: "bg-action text-white hover:bg-brand active:bg-brand active:shadow-[inset_0_1px_2px_rgba(41,37,36,0.18)] disabled:bg-border disabled:text-muted",
        secondary: "border border-border bg-surface text-text hover:bg-bg active:bg-mint disabled:bg-border disabled:text-muted",
        ghost: "bg-transparent text-action hover:bg-mint/40 active:bg-mint disabled:text-muted",
        destructive: "bg-danger text-white hover:bg-danger-pressed active:bg-danger-pressed disabled:bg-border disabled:text-muted",
        link: "h-auto min-w-0 bg-transparent p-0 text-action underline",
      },
      size: {
        sm: "h-8 min-w-[88px] px-3 text-[14px]",
        md: "h-10 min-w-[88px] px-4 text-body",
        lg: "h-12 min-w-[88px] px-4 text-body",
        icon: "h-10 w-10 min-w-0",
      },
    },
    defaultVariants: { variant: "primary", size: "md" },
  },
);

export function Button({
  className,
  variant,
  size,
  loading,
  children,
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & VariantProps<typeof buttonStyles> & { loading?: boolean }) {
  return (
    <button className={cn(buttonStyles({ variant, size }), className)} disabled={props.disabled || loading} {...props}>
      {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
      {children}
    </button>
  );
}

export function Field({
  label,
  hint,
  error,
  required,
  optional,
  children,
}: {
  label: string;
  hint?: string;
  error?: string;
  required?: boolean;
  optional?: string;
  children: ReactNode;
}) {
  const id = useId();
  return (
    <label className="block" htmlFor={id}>
      <span className="mb-2 block text-[14px] font-medium leading-5 text-text">
        {label}
        {required ? <span className="text-danger"> *</span> : null}
        {optional ? <span className="font-normal text-muted"> ({optional})</span> : null}
      </span>
      <div data-field-root={id}>{children}</div>
      {error ? <span className="mt-1 block text-caption text-danger">{error}</span> : hint ? <span className="mt-1 block text-caption text-muted">{hint}</span> : null}
    </label>
  );
}

const controlClass =
  "tap control-ring h-10 w-full rounded-control border border-muted bg-surface px-3 text-body text-text outline-none placeholder:text-muted transition-[border-color,box-shadow] duration-150 disabled:bg-bg disabled:text-muted";

export function TextInput(props: React.InputHTMLAttributes<HTMLInputElement> & { invalid?: boolean }) {
  const { invalid, className, ...rest } = props;
  return <input className={cn(controlClass, invalid && "border-danger shadow-[0_0_0_3px_rgba(185,28,28,0.16)]", className)} {...rest} />;
}

export function TextArea(props: React.TextareaHTMLAttributes<HTMLTextAreaElement>) {
  const { className, ...rest } = props;
  return <textarea className={cn(controlClass, "min-h-24 py-2", className)} {...rest} />;
}

export function Select({
  value,
  onChange,
  options,
  placeholder,
  invalid,
  className,
  "aria-label": ariaLabel,
}: {
  value: string;
  onChange: (value: string) => void;
  options: { value: string; label: string; disabled?: boolean }[];
  placeholder?: string;
  invalid?: boolean;
  className?: string;
  "aria-label"?: string;
}) {
  const [native, setNative] = useState(false);
  const [open, setOpen] = useState(false);
  const [menuStyle, setMenuStyle] = useState<CSSProperties>({});
  const rootRef = useRef<HTMLDivElement>(null);
  const menuRef = useRef<HTMLUListElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    const media = window.matchMedia("(max-width: 639px)");
    const update = () => setNative(media.matches);
    update();
    media.addEventListener("change", update);
    return () => media.removeEventListener("change", update);
  }, []);
  useLayoutEffect(() => {
    if (!open) return;
    const place = () => {
      const button = buttonRef.current;
      if (!button) return;
      const rect = button.getBoundingClientRect();
      const menu = menuRef.current;
      const gap = 4;
      const spaceBelow = window.innerHeight - rect.bottom - gap;
      const spaceAbove = rect.top - gap;
      const openUp = spaceBelow < 180 && spaceAbove > spaceBelow;
      const menuWidth = Math.min(240, Math.max(rect.width, menu?.offsetWidth ?? rect.width));
      let left = rect.left;
      if (left + menuWidth > window.innerWidth - 8) left = Math.max(8, rect.right - menuWidth);
      const style: CSSProperties = {
        position: "fixed",
        zIndex: 80,
        left,
        minWidth: rect.width,
        maxWidth: 240,
        maxHeight: Math.min(240, Math.max(96, openUp ? spaceAbove : spaceBelow)),
      };
      if (openUp) style.bottom = window.innerHeight - rect.top + gap;
      else style.top = rect.bottom + gap;
      setMenuStyle(style);
    };
    place();
    window.addEventListener("resize", place);
    window.addEventListener("scroll", place, true);
    return () => {
      window.removeEventListener("resize", place);
      window.removeEventListener("scroll", place, true);
    };
  }, [open]);
  useEffect(() => {
    if (!open) return;
    const close = (event: Event) => {
      const target = event.target as Node;
      if (rootRef.current?.contains(target) || menuRef.current?.contains(target)) return;
      setOpen(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    document.addEventListener("pointerdown", close);
    document.addEventListener("focusin", close);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", close);
      document.removeEventListener("focusin", close);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);
  if (native) {
    return (
      <select className={cn(controlClass, invalid && "border-danger", className)} aria-label={ariaLabel} value={value} onChange={(event) => onChange(event.target.value)}>
        {placeholder ? <option value="">{placeholder}</option> : null}
        {options.map((option) => (
          <option key={option.value} value={option.value} disabled={option.disabled}>
            {option.label}
          </option>
        ))}
      </select>
    );
  }
  const current = options.find((option) => option.value === value);
  return (
    <div ref={rootRef} className={cn("relative", className)}>
      <button ref={buttonRef} type="button" className={cn(controlClass, "flex items-center justify-between px-2 text-start text-text", invalid && "border-danger")} aria-label={ariaLabel} aria-haspopup="listbox" aria-expanded={open} onClick={() => setOpen((value) => !value)}>
        <span className={cn("truncate", current ? "text-text" : "text-muted")}>{current?.label ?? placeholder}</span>
        <ChevronDown className={cn("h-4 w-4 shrink-0 text-muted transition-transform", open && "rotate-180")} />
      </button>
      {open ? createPortal(
        <ul ref={menuRef} role="listbox" style={menuStyle} className="w-max overflow-auto rounded-control border border-border bg-surface py-1 shadow-2">
          {options.map((option) => (
            <li key={option.value}>
              <button
                type="button"
                role="option"
                aria-selected={option.value === value}
                disabled={option.disabled}
                className={cn("flex w-full items-center justify-between gap-3 px-3 py-2 text-start text-body text-text transition-colors", option.disabled ? "cursor-not-allowed text-muted" : option.value === value ? "bg-mint font-medium text-brand" : "hover:bg-mint")}
                onClick={() => {
                  if (option.disabled) return;
                  onChange(option.value);
                  setOpen(false);
                }}
              >
                {option.label}
                {option.value === value ? <Check className="h-4 w-4 shrink-0 text-primary" /> : null}
              </button>
            </li>
          ))}
        </ul>,
        document.body,
      ) : null}
    </div>
  );
}

export function Switch({ checked, onChange, label }: { checked: boolean; onChange: (value: boolean) => void; label: string }) {
  return (
    <button type="button" role="switch" aria-checked={checked} aria-label={label} onClick={() => onChange(!checked)} className={cn("relative h-6 w-11 rounded-full transition-colors", checked ? "bg-primary" : "bg-border")}>
      <span className={cn("absolute top-0.5 h-5 w-5 rounded-full bg-surface shadow-1 transition-all", checked ? "end-0.5" : "start-0.5")} />
    </button>
  );
}

export function Checkbox({ checked, onChange, label }: { checked: boolean; onChange: (value: boolean) => void; label: ReactNode }) {
  return (
    <label className="flex min-h-11 cursor-pointer items-center gap-3 text-body">
      <input type="checkbox" className="h-5 w-5 accent-primary" checked={checked} onChange={(event) => onChange(event.target.checked)} />
      <span>{label}</span>
    </label>
  );
}

export function Alert({ tone = "info", title, children }: { tone?: "info" | "success" | "warning" | "danger"; title?: string; children?: ReactNode }) {
  const styles = {
    info: "border-brand bg-mint text-brand",
    success: "border-brand bg-mint text-brand",
    warning: "border-warning bg-warning-tint text-warning-text",
    danger: "border-danger bg-danger-tint text-danger",
  }[tone];
  return (
    <div className={cn("rounded-card border px-4 py-3 text-body", styles)} role={tone === "danger" ? "alert" : "status"}>
      {title ? <p className="font-semibold">{title}</p> : null}
      {children ? <div className={title ? "mt-1" : ""}>{children}</div> : null}
    </div>
  );
}

export function Card({ title, action, children, className }: { title?: string; action?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={cn("rounded-card border border-border bg-surface p-5 shadow-1", className)}>
      {title || action ? (
        <div className="mb-4 flex items-center justify-between gap-3">
          {title ? <h2 className="lh-card text-card font-semibold">{title}</h2> : <span />}
          {action}
        </div>
      ) : null}
      {children}
    </section>
  );
}

function useOverlayFocus(open: boolean, onClose: () => void, ref: RefObject<HTMLDivElement | null>, trapTab: boolean) {
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  const previousRef = useRef<HTMLElement | null>(null);
  const wasOpenRef = useRef(false);
  if (open && !wasOpenRef.current && typeof document !== "undefined") {
    const active = document.activeElement;
    previousRef.current = active instanceof HTMLElement ? active : null;
  }
  wasOpenRef.current = open;

  useEffect(() => {
    if (!open) return;
    const node = ref.current;
    if (node && !node.contains(document.activeElement)) node.focus();
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onCloseRef.current();
      if (!trapTab || event.key !== "Tab" || !node) return;
      const items = node.querySelectorAll<HTMLElement>("button, a, input, select, textarea, [tabindex]");
      if (!items.length) return;
      const first = items[0];
      const last = items[items.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };
    document.addEventListener("keydown", onKey);
    const previous = previousRef.current;
    return () => {
      document.removeEventListener("keydown", onKey);
      if (node?.isConnected) return;
      if (previous?.isConnected) previous.focus();
    };
  }, [open, ref, trapTab]);
}

export function Dialog({ open, title, onClose, children, wide, half }: { open: boolean; title: string; onClose: () => void; children: ReactNode; wide?: boolean; half?: boolean }) {
  const t = useTranslations("common");
  const ref = useRef<HTMLDivElement>(null);
  useOverlayFocus(open, onClose, ref, true);
  if (!open || typeof document === "undefined") return null;
  return createPortal(
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-text/40 p-4" onMouseDown={onClose}>
      <div ref={ref} role="dialog" aria-modal="true" aria-label={title} tabIndex={-1} className={cn("anim-rise overflow-auto rounded-overlay bg-surface p-6 shadow-3", half ? "h-[80vh] w-[96vw] max-h-[90vh] md:w-1/2" : cn("max-h-[90vh] w-full", wide ? "max-w-[720px]" : "max-w-[560px]"))} onMouseDown={(event) => event.stopPropagation()}>
        <div className="mb-4 flex items-start justify-between gap-3">
          <h2 className="text-section font-semibold">{title}</h2>
          <button type="button" className="tap rounded-control p-2" onClick={onClose} aria-label={t("close")}>
            <X className="h-5 w-5" />
          </button>
        </div>
        {children}
      </div>
    </div>,
    document.body,
  );
}

export function Sheet({ open, title, onClose, children, width = "lg" }: { open: boolean; title: string; onClose: () => void; children: ReactNode; width?: "md" | "lg" }) {
  const t = useTranslations("common");
  const ref = useRef<HTMLDivElement>(null);
  useOverlayFocus(open, onClose, ref, false);
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 bg-text/40" onMouseDown={onClose}>
      <div ref={ref} role="dialog" aria-modal="true" aria-label={title} tabIndex={-1} className={cn("anim-drawer absolute inset-y-0 end-0 flex h-full w-full flex-col bg-surface shadow-3 sm:max-w-none", width === "md" ? "md:w-drawer" : "md:w-drawer-lg")} onMouseDown={(event) => event.stopPropagation()}>
        <div className="flex items-center justify-between border-b border-border px-5 py-4">
          <h2 className="text-section font-semibold">{title}</h2>
          <button type="button" className="tap rounded-control p-2" onClick={onClose} aria-label={t("close")}>
            <X className="h-5 w-5" />
          </button>
        </div>
        <div className="flex-1 overflow-auto p-5">{children}</div>
      </div>
    </div>
  );
}

export function Tabs({ tabs, value, onChange }: { tabs: { id: string; label: string; count?: number }[]; value: string; onChange: (id: string) => void }) {
  return (
    <div role="tablist" className="flex gap-4 overflow-auto border-b border-border">
      {tabs.map((tab) => (
        <button key={tab.id} role="tab" aria-selected={tab.id === value} className={cn("shrink-0 border-b-2 px-1 py-3 text-nav font-medium", tab.id === value ? "border-primary font-semibold text-text" : "border-transparent text-muted")} onClick={() => onChange(tab.id)}>
          {tab.label}
          {tab.count !== undefined ? <span className="ms-2 tabular">{tab.count}</span> : null}
        </button>
      ))}
    </div>
  );
}

export function EmptyState({ icon, text, action }: { icon?: ReactNode; text: string; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center gap-3 px-4 py-10 text-center">
      <div className="text-muted">{icon}</div>
      <p className="text-body">{text}</p>
      {action}
    </div>
  );
}

export function Avatar({ name, size = 40 }: { name: string; size?: number }) {
  const letters = name.trim().split(/\s+/).slice(0, 2).map((part) => part[0]).join("");
  return (
    <span className="inline-flex shrink-0 items-center justify-center rounded-full bg-mint font-semibold text-brand" style={{ width: size, height: size, fontSize: size < 32 ? 11 : 14 }}>
      {letters}
    </span>
  );
}

export function PageHeader({ title, description, action }: { title: string; description?: string; action?: ReactNode }) {
  return (
    <div className="mb-6 flex flex-wrap items-start justify-between gap-3">
      <div>
        <h1 className="lh-title text-page-title font-semibold">{title}</h1>
        {description ? <p className="mt-1 text-body text-muted">{description}</p> : null}
      </div>
      {action ? <div className="hidden sm:block">{action}</div> : null}
      {action ? <div className="fixed bottom-4 end-4 z-20 sm:hidden">{action}</div> : null}
    </div>
  );
}

type ToastItem = { id: string; tone: "success" | "error"; message: string };
type ConfirmRequest = { title: string; body: string; confirm: string; destructive?: boolean; reason?: boolean };

const UiContext = createContext<{
  toast: (tone: "success" | "error", message: string) => void;
  confirm: (request: ConfirmRequest) => Promise<string | null>;
} | null>(null);

export function useUi() {
  const value = useContext(UiContext);
  if (!value) throw new Error("ui");
  return value;
}

export function UiProvider({ children }: { children: ReactNode }) {
  const t = useTranslations("common");
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const [request, setRequest] = useState<(ConfirmRequest & { resolve: (value: string | null) => void }) | null>(null);
  const [reason, setReason] = useState("");
  const toast = (tone: "success" | "error", message: string) => {
    const id = crypto.randomUUID();
    setToasts((items) => [...items, { id, tone, message }].slice(-3));
    if (tone === "success") setTimeout(() => setToasts((items) => items.filter((item) => item.id !== id)), 5000);
  };
  const confirm = (value: ConfirmRequest) =>
    new Promise<string | null>((resolve) => {
      setReason("");
      setRequest({ ...value, resolve });
    });
  return (
    <UiContext.Provider value={{ toast, confirm }}>
      {children}
      <div className="fixed bottom-4 end-4 z-[60] hidden w-[360px] space-y-2 sm:block">
        {toasts.map((item) => (
          <ToastView key={item.id} item={item} onClose={() => setToasts((items) => items.filter((toast) => toast.id !== item.id))} />
        ))}
      </div>
      <div className="fixed inset-x-4 top-4 z-[60] space-y-2 sm:hidden">
        {toasts.map((item) => (
          <ToastView key={item.id} item={item} onClose={() => setToasts((items) => items.filter((toast) => toast.id !== item.id))} />
        ))}
      </div>
      {request ? (
        <Dialog
          open
          title={request.title}
          onClose={() => {
            request.resolve(null);
            setRequest(null);
          }}
        >
          <p className="text-body">{request.body}</p>
          {request.reason ? <TextArea autoFocus className="mt-4" value={reason} onChange={(event) => setReason(event.target.value)} /> : null}
          <div className="mt-6 flex justify-end gap-3">
            <Button
              variant="secondary"
              onClick={() => {
                request.resolve(null);
                setRequest(null);
              }}
            >
              {t("cancel")}
            </Button>
            <Button
              variant={request.destructive ? "destructive" : "primary"}
              disabled={request.reason ? reason.trim().length < 3 : false}
              onClick={() => {
                request.resolve(request.reason ? reason.trim() : "");
                setRequest(null);
              }}
            >
              {request.confirm}
            </Button>
          </div>
        </Dialog>
      ) : null}
    </UiContext.Provider>
  );
}

function ToastView({ item, onClose }: { item: ToastItem; onClose: () => void }) {
  const t = useTranslations("common");
  return (
    <div className={cn("flex items-start justify-between gap-3 rounded-card border bg-surface p-3 shadow-2", item.tone === "error" ? "border-danger" : "border-border")}>
      <p className="text-table">{item.message}</p>
      <button type="button" onClick={onClose} aria-label={t("close")}>
        <X className="h-4 w-4" />
      </button>
    </div>
  );
}

export function Skeleton({ className }: { className?: string }) {
  return <div className={cn("skeleton rounded-control", className)} />;
}
