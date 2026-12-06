"use client";

/**
 * Career compass tabs (2026-12-06). The page used to be one scroll of
 * fourteen sections; now it opens on one next step and keeps the rest a
 * tap away.
 *
 * Every panel is rendered by the server and passed in, so switching is
 * instant: no request, no spinner, works on a slow connection once the
 * page has loaded. The URL keeps `?tab=` in step through the native
 * History API (which the Next router reads), so a refresh or a shared
 * link lands on the same tab.
 */

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
} from "react";

export interface CompassTab {
  id: string;
  label: string;
  /** Small count shown beside the label; hidden when 0 or undefined. */
  count?: number;
  panel: ReactNode;
}

export const COMPASS_TAB_EVENT = "compass:tab";

export function CompassTabs({
  tabs,
  initial,
  label,
}: {
  tabs: CompassTab[];
  initial: string;
  label: string;
}) {
  const [active, setActive] = useState(
    tabs.some((t) => t.id === initial) ? initial : (tabs[0]?.id ?? ""),
  );
  const listRef = useRef<HTMLDivElement>(null);

  const select = useCallback(
    (id: string, opts?: { scrollIntoView?: boolean }) => {
      if (!tabs.some((t) => t.id === id)) return;
      setActive(id);
      const url = new URL(window.location.href);
      if (id === tabs[0]?.id) url.searchParams.delete("tab");
      else url.searchParams.set("tab", id);
      window.history.replaceState(
        null,
        "",
        url.pathname + url.search + url.hash,
      );
      // Keep the chosen tab in view when the bar scrolls sideways.
      document
        .getElementById(`compass-tab-${id}`)
        ?.scrollIntoView({ inline: "nearest", block: "nearest" });
      if (opts?.scrollIntoView) {
        listRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
      }
    },
    [tabs],
  );

  // Buttons inside the server-rendered panels ("See your full route")
  // ask for a tab through a window event.
  useEffect(() => {
    const onJump = (e: Event) => {
      const id = (e as CustomEvent<string>).detail;
      if (typeof id === "string") select(id, { scrollIntoView: true });
    };
    window.addEventListener(COMPASS_TAB_EVENT, onJump);
    return () => window.removeEventListener(COMPASS_TAB_EVENT, onJump);
  }, [select]);

  function onKeyDown(e: KeyboardEvent<HTMLDivElement>) {
    const i = tabs.findIndex((t) => t.id === active);
    let next = i;
    if (e.key === "ArrowRight") next = (i + 1) % tabs.length;
    else if (e.key === "ArrowLeft") next = (i - 1 + tabs.length) % tabs.length;
    else if (e.key === "Home") next = 0;
    else if (e.key === "End") next = tabs.length - 1;
    else return;
    e.preventDefault();
    const id = tabs[next]!.id;
    select(id);
    document.getElementById(`compass-tab-${id}`)?.focus();
  }

  return (
    <div>
      <div
        ref={listRef}
        role="tablist"
        aria-label={label}
        onKeyDown={onKeyDown}
        className="-mx-4 flex scroll-mt-4 gap-1 overflow-x-auto border-b-2 border-[color:var(--color-ink)] px-4 [scrollbar-width:none] md:mx-0 md:px-0 [&::-webkit-scrollbar]:hidden"
      >
        {tabs.map((t) => {
          const on = t.id === active;
          return (
            <button
              key={t.id}
              id={`compass-tab-${t.id}`}
              type="button"
              role="tab"
              aria-selected={on}
              aria-controls={`compass-panel-${t.id}`}
              tabIndex={on ? 0 : -1}
              onClick={() => select(t.id)}
              className={
                "relative inline-flex min-h-11 shrink-0 items-center gap-2 whitespace-nowrap rounded-t-[var(--radius-sm)] px-4 py-2.5 text-sm transition-colors duration-200 " +
                (on
                  ? "bg-[color:var(--color-ink)] font-medium text-[color:var(--color-paper)]"
                  : "text-[color:var(--color-ink-soft)] hover:bg-[color:var(--color-surface-sunk)] hover:text-[color:var(--color-ink)]")
              }
            >
              {t.label}
              {!!t.count && (
                <span
                  className={
                    "inline-flex min-w-5 items-center justify-center rounded-full px-1.5 text-[0.68rem] tabular " +
                    (on
                      ? "bg-[color:var(--color-accent)] text-[color:var(--color-ink)]"
                      : "bg-[color:var(--color-surface-sunk)] text-[color:var(--color-ink)]")
                  }
                >
                  {t.count}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {tabs.map((t) => (
        <div
          key={t.id}
          id={`compass-panel-${t.id}`}
          role="tabpanel"
          aria-labelledby={`compass-tab-${t.id}`}
          hidden={t.id !== active}
          className="compass-panel pt-6"
        >
          {t.panel}
        </div>
      ))}
    </div>
  );
}

/** A button inside a panel that opens another tab. */
export function CompassTabJump({
  to,
  className,
  children,
}: {
  to: string;
  className?: string;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      className={className}
      onClick={() =>
        window.dispatchEvent(new CustomEvent(COMPASS_TAB_EVENT, { detail: to }))
      }
    >
      {children}
    </button>
  );
}
