import { Link, useLocation, useNavigate } from "@tanstack/react-router";
import { useEffect, useRef, useState, type ReactNode } from "react";
import {
  Activity,
  ArrowUpRight,
  Bell,
  ChevronDown,
  ChevronsUpDown,
  Menu,
  Moon,
  PanelLeftClose,
  Search,
  Sparkles,
  Sun,
  X,
} from "lucide-react";
import { navigation } from "./navigation";
import { useCurrentUser, userLabel } from "@/lib/api/auth";
import { getApiConfig } from "@/lib/api/client";
import { formatDate } from "@/lib/api/datasets";
import { useWorkspaceActivity, type ActivityItem } from "./use-activity";
import { Dialog, DialogContent, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
export function Brand() {
  return (
    <span className="brand">
      <span className="brand-symbol">
        <Activity size={22} strokeWidth={2.6} />
      </span>
      <span>
        AutoInsight<span className="brand-ai"> AI</span>
      </span>
    </span>
  );
}

function NotificationPopup({
  signedIn,
  activity,
  selectedKey,
  onSelect,
  onClose,
}: {
  signedIn: boolean;
  activity: ActivityItem[];
  selectedKey: string | null;
  onSelect: (key: string) => void;
  onClose: () => void;
}) {
  const selected = activity.find((item) => item.key === selectedKey) ?? activity[0];

  return (
    <div className="notification-popup" role="dialog" aria-label="Notifications">
      <div className="notification-popup-header">
        <div>
          <strong>Notifications</strong>
          <span>Recent workspace activity</span>
        </div>
        <button className="notification-close" onClick={onClose} aria-label="Close notifications">
          <X size={16} />
        </button>
      </div>
      {!signedIn ? (
        <div className="notification-empty">
          <Bell size={28} />
          <strong>Sign in to see activity</strong>
          <span>Dataset uploads and trained models will appear here.</span>
        </div>
      ) : activity.length === 0 ? (
        <div className="notification-empty">
          <Bell size={28} />
          <strong>You’re all caught up</strong>
          <span>No recent workspace activity.</span>
        </div>
      ) : (
        <>
          <ul className="notification-items">
            {activity.slice(0, 8).map((item) => (
              <li key={item.key}>
                <button
                  className={`notification-item ${selected?.key === item.key ? "selected" : ""}`}
                  onClick={() => onSelect(item.key)}
                >
                  <span className="activity-icon">
                    <item.icon size={15} />
                  </span>
                  <span className="activity-text">
                    <strong>{item.title}</strong>
                    <span>{item.detail}</span>
                  </span>
                  <time>{formatDate(item.at)}</time>
                </button>
              </li>
            ))}
          </ul>
          {selected && (
            <div className="notification-details">
              <span className="notification-details-label">Details</span>
              <strong>{selected.title}</strong>
              <p>{selected.detail || "No additional details available."}</p>
              <time>{formatDate(selected.at)}</time>
              {selected.to && (
                <Link className="notification-open" to={selected.to} onClick={onClose}>
                  Open <ArrowUpRight size={13} />
                </Link>
              )}
            </div>
          )}
        </>
      )}
    </div>
  );
}

export function WorkspaceShell({ children }: { children: ReactNode }) {
  const { pathname } = useLocation();
  const [collapsed, setCollapsed] = useState(false);
  const [mobile, setMobile] = useState(false);
  const [dark, setDark] = useState(false);
  const [search, setSearch] = useState(false);
  const [query, setQuery] = useState("");
  const [activeResult, setActiveResult] = useState(0);
  const navigate = useNavigate();
  const [notifications, setNotifications] = useState(false);
  const [selectedNotification, setSelectedNotification] = useState<string | null>(null);
  const notificationRef = useRef<HTMLDivElement>(null);
  const [ready, setReady] = useState(false);
  // Keep-alive: visited routes stay mounted (hidden) so local UI state —
  // chat messages, expanded sections, form inputs, scroll — survives
  // navigation instead of resetting on every section change.
  const childrenRef = useRef(children);
  childrenRef.current = children;
  const [pages, setPages] = useState<Record<string, ReactNode>>({});
  const meQuery = useCurrentUser();
  const { signedIn: activitySignedIn, activity } = useWorkspaceActivity();
  const [lastSeen, setLastSeen] = useState(0);
  useEffect(() => {
    try {
      setLastSeen(Number(localStorage.getItem("autointel.notifSeen") ?? 0) || 0);
    } catch {
      /* storage unavailable */
    }
  }, []);
  const unreadCount = activity.filter((item) => {
    const t = Date.parse(item.at ?? "");
    return Number.isFinite(t) && t > lastSeen;
  }).length;
  const openNotifications = () => {
    setNotifications((open) => !open);
    setSelectedNotification((selected) => selected ?? activity[0]?.key ?? null);
    const now = Date.now();
    setLastSeen(now);
    try {
      localStorage.setItem("autointel.notifSeen", String(now));
    } catch {
      /* storage unavailable */
    }
  };
  useEffect(() => {
    if (!notifications) return;
    const closeOnOutsideClick = (event: PointerEvent) => {
      if (!notificationRef.current?.contains(event.target as Node)) setNotifications(false);
    };
    document.addEventListener("pointerdown", closeOnOutsideClick);
    return () => document.removeEventListener("pointerdown", closeOnOutsideClick);
  }, [notifications]);
  const user = userLabel(meQuery.data);
  // Auth token lives in localStorage — unreadable during SSR. Report
  // signed-out until mounted so server and client render identically.
  const signedIn = ready && !!getApiConfig().token;
  const displayName = user?.name ?? "Workspace visitor";
  const avatarLetter = (displayName[0] ?? "W").toUpperCase();
  useEffect(() => {
    setReady(true);
  }, []);
  const firstNav = useRef(true);
  useEffect(() => {
    setPages((prev) => {
      if (prev[pathname]) return prev;
      const next = { ...prev, [pathname]: childrenRef.current };
      const keys = Object.keys(next);
      // Cap retained pages so long sessions don't accumulate DOM.
      for (const k of keys.slice(0, Math.max(0, keys.length - 15))) {
        if (k !== pathname) delete next[k];
      }
      return next;
    });
    // Notify kept-alive pages that they became visible again so they can
    // refresh their data without losing local UI state.
    if (firstNav.current) {
      firstNav.current = false;
    } else {
      window.dispatchEvent(new CustomEvent("route-activated", { detail: pathname }));
    }
  }, [pathname]);
  useEffect(() => {
    document.documentElement.classList.toggle("dark", dark);
  }, [dark]);
  // Reset the highlighted result whenever the query or dialog state changes.
  useEffect(() => {
    setActiveResult(0);
  }, [query, search]);
  // Global search shortcut: Ctrl+K (Windows/Linux) or Cmd+K (macOS).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setSearch((open) => {
          if (!open) setQuery("");
          return !open;
        });
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
  if (pathname === "/login" || pathname === "/register") return <>{children}</>;
  const current = navigation.find((item) => item.path === pathname)?.label ?? "Workspace";
  const q = query.trim().toLowerCase();
  const results = navigation.filter((item) => item.label.toLowerCase().includes(q));
  const resultGroups = (["WORKSPACE", "INTELLIGENCE", "MANAGE"] as const)
    .map((g) => ({ group: g, items: results.filter((i) => i.group === g) }))
    .filter((g) => g.items.length > 0);
  const flatResults = resultGroups.flatMap((g) => g.items);
  const openResult = (item: (typeof navigation)[number]) => {
    setSearch(false);
    setQuery("");
    void navigate({ to: item.path });
  };
  const onSearchKey = (e: React.KeyboardEvent) => {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      if (!flatResults.length) return;
      setActiveResult((i) =>
        e.key === "ArrowDown"
          ? (i + 1) % flatResults.length
          : (i - 1 + flatResults.length) % flatResults.length,
      );
    } else if (e.key === "Enter" && flatResults[activeResult]) {
      e.preventDefault();
      openResult(flatResults[activeResult]);
    }
  };
  return (
    <div className={`workspace ${collapsed ? "sidebar-collapsed" : ""}`}>
      {mobile && (
        <button
          className="mobile-scrim"
          aria-label="Close navigation"
          onClick={() => setMobile(false)}
        />
      )}
      <aside className={`sidebar ${mobile ? "is-open" : ""}`}>
        <Link to="/" className="brand-link" aria-label="AutoInsight AI home">
          <Brand />
        </Link>
        <Link to={signedIn ? "/settings" : "/login"} className="workspace-picker">
          <span className="workspace-avatar">{avatarLetter}</span>
          <span className="nav-label">
            <strong>{displayName}</strong>
            <small>{user?.email ?? (signedIn ? "Signed in" : "Sign in to continue")}</small>
          </span>
          <ChevronsUpDown size={14} className="nav-label" />
        </Link>
        <nav aria-label="Main navigation">
          {["WORKSPACE", "INTELLIGENCE", "MANAGE"].map((group) => (
            <div className="nav-group" key={group}>
              <p className="nav-section nav-label">{group}</p>
              {navigation
                .filter((item) => item.group === group)
                .map((item) => (
                  <Link
                    key={item.path}
                    to={item.path}
                    onClick={() => setMobile(false)}
                    className={`nav-item ${pathname === item.path ? "active" : ""}`}
                    title={item.label}
                  >
                    <item.icon size={18} />
                    <span className="nav-label">{item.label}</span>
                    {item.path === "/insights" && <span className="tiny-badge nav-label">AI</span>}
                  </Link>
                ))}
            </div>
          ))}
        </nav>
        <div className="sidebar-bottom">
          <div className="sidebar-note nav-label">
            <span className="note-icon">
              <Sparkles size={17} />
            </span>
            <strong>Your data. More possibilities.</strong>
            <p>Turn complex data into your next big idea.</p>
            <Link to="/insights">
              Explore AI Insights <ArrowUpRight size={14} />
            </Link>
          </div>
        </div>
      </aside>
      <div className="workspace-body">
        <header className="topbar">
          <div className="topbar-breadcrumb">
            <button
              className="icon-button desktop-toggle"
              aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
              onClick={() => setCollapsed(!collapsed)}
            >
              <PanelLeftClose size={18} />
            </button>
            <button
              className="icon-button mobile-toggle"
              aria-label="Open navigation"
              onClick={() => setMobile(true)}
            >
              <Menu size={19} />
            </button>
            <span className="breadcrumb-divider" />
            <span className="muted-text">Workspace</span>
            <span className="breadcrumb-slash">/</span>
            <span>{current}</span>
          </div>
          <div className="topbar-actions">
            <button className="search-trigger" onClick={() => setSearch(true)}>
              <Search size={16} />
              <span>Search anything...</span>
            </button>
            {ready && (
              <button
                className="icon-button"
                aria-label={dark ? "Switch to light theme" : "Switch to dark theme"}
                onClick={() => setDark(!dark)}
              >
                {dark ? <Sun size={18} /> : <Moon size={18} />}
              </button>
            )}
            <div className="notification-anchor" ref={notificationRef}>
              <button
                className="icon-button notification-button"
                aria-label={
                  unreadCount > 0 ? `Notifications (${unreadCount} unread)` : "Notifications"
                }
                aria-expanded={notifications}
                onClick={openNotifications}
              >
                <Bell size={18} />
                {unreadCount > 0 && (
                  <span className="notif-badge">{unreadCount > 9 ? "9+" : unreadCount}</span>
                )}
              </button>
              {notifications && (
                <NotificationPopup
                  signedIn={activitySignedIn}
                  activity={activity}
                  selectedKey={selectedNotification}
                  onSelect={setSelectedNotification}
                  onClose={() => setNotifications(false)}
                />
              )}
            </div>
            <span className="topbar-divider" />
            <Link
              to={signedIn ? "/settings" : "/login"}
              className="user-avatar small"
              aria-label={signedIn ? "Account settings" : "Sign in"}
            >
              {avatarLetter}
            </Link>
          </div>
        </header>
        <main className="main-content">
          {(pages[pathname] ? Object.keys(pages) : [...Object.keys(pages), pathname]).map(
            (path) => (
              <div
                key={path}
                className="page-keepalive"
                hidden={path !== pathname}
                aria-hidden={path !== pathname}
              >
                {path === pathname ? children : pages[path]}
              </div>
            ),
          )}
        </main>
        <footer className="workspace-footer">
          <span>© 2026 AutoInsight AI</span>
          <span>
            <span className={`status-dot ${signedIn ? "ok" : "neutral"}`} />{" "}
            {signedIn ? "Signed in" : "Not signed in"} <span className="footer-divider">|</span>{" "}
            Designed for discovery
          </span>
        </footer>
      </div>
      <Dialog open={search} onOpenChange={setSearch}>
        <DialogContent>
          <DialogTitle>Find your next insight</DialogTitle>
          <DialogDescription>Search workspace tools and pages.</DialogDescription>
          <Input
            autoFocus
            placeholder="Search pages..."
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={onSearchKey}
          />
          <div className="search-results">
            {resultGroups.map((g) => (
              <div className="search-group" key={g.group}>
                <p className="search-group-label">{g.group}</p>
                {g.items.map((item) => {
                  const idx = flatResults.indexOf(item);
                  const active = idx === activeResult;
                  return (
                    <Link
                      to={item.path}
                      key={item.path}
                      role="option"
                      aria-selected={active}
                      className={active ? "active" : ""}
                      onClick={() => {
                        setSearch(false);
                        setQuery("");
                      }}
                      onMouseEnter={() => setActiveResult(idx)}
                    >
                      <item.icon size={18} />
                      <span className="nav-label">{item.label}</span>
                      <ArrowUpRight size={15} />
                    </Link>
                  );
                })}
              </div>
            ))}
            {flatResults.length === 0 && <p>No pages match your search.</p>}
          </div>
          <div className="search-hint">
            <span>
              <kbd>↑</kbd>
              <kbd>↓</kbd> navigate
            </span>
            <span>
              <kbd>↵</kbd> open
            </span>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
