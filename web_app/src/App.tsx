import { MouseEvent, useEffect, useRef, useState } from "react";
import { getHealthReadiness, logoutSession, setAuthFailureHandler, setAuthToken } from "./api/client";
import { AuthUser, HealthReadinessResponse } from "./api/types";
import { AUTH_ACTIVITY_PERSIST_MS, buildAuthSession, isAuthSessionExpired, withSessionActivity, readAuthSessionFromStorage, writeAuthSessionToStorage, clearAuthSessionFromStorage } from "./shared/session";
import { NavKey } from "./shared/preferences";
import { AuthNetworkBackground, AuthView } from "./screens/AuthView";
import { DashboardView } from "./screens/DashboardView";
import { BiddingView } from "./screens/BiddingView";
import { JobsSelection, JobsView } from "./screens/JobsView";
import { JobFilesView } from "./screens/JobFilesView";
import { SettingsView } from "./screens/SettingsView";
import { CalendarView } from "./screens/CalendarView";
import { ReportsInsightsView } from "./screens/ReportsInsightsView";

const navItems: Array<{ key: NavKey; label: string; icon: string }> = [
  { key: "dashboard", label: "Dashboard", icon: "DG" },
  { key: "bidding", label: "Bidding", icon: "BD" },
  { key: "jobs", label: "Jobs", icon: "JB" },
  { key: "jobfiles", label: "Job Files", icon: "JF" },
  { key: "calendar", label: "Calendar", icon: "CL" },
  { key: "reports", label: "Reports & Insights", icon: "RP" },
];
const settingsNavItem = { key: "settings" as const, label: "Settings", icon: "⚙" };
function summarizeReadinessFailure(report: HealthReadinessResponse): string {
  const failingRequiredChecks = Object.entries(report.checks).filter(
    ([, check]) => check.required && check.status === "fail",
  );

  if (failingRequiredChecks.length > 0) {
    return failingRequiredChecks.map(([key, check]) => `${key}: ${check.message}`).join(" | ");
  }

  const degradedChecks = Object.entries(report.checks).filter(([, check]) => check.status === "degraded");
  if (degradedChecks.length > 0) {
    return degradedChecks.map(([key, check]) => `${key}: ${check.message}`).join(" | ");
  }

  return "Backend is still starting. Please retry.";
}

function App() {
  const [health, setHealth] = useState("starting");
  const [startupState, setStartupState] = useState<"checking" | "ready" | "error">("checking");
  const [startupMessage, setStartupMessage] = useState<string>("Checking backend readiness...");
  const [activeView, setActiveView] = useState<NavKey>("dashboard");
  const [jobsSelection, setJobsSelection] = useState<JobsSelection>({});
  const [dashboardCalendar, setDashboardCalendar] = useState<{ date: string; mode: "day" | "week" }>();
  const navigate = (view: NavKey) => {
    setJobsSelection({});
    setDashboardCalendar(undefined);
    setActiveView(view);
  };
  const [biddingEntryMode, setBiddingEntryMode] = useState<"resume" | "new">("resume");
  const [jobFilesFocusId, setJobFilesFocusId] = useState<number | null>(null);
  const [authUser, setAuthUser] = useState<AuthUser | null>(null);
  const [authNotice, setAuthNotice] = useState<string | null>(null);
  const [isSidebarCollapsed, setIsSidebarCollapsed] = useState(false);
  const authShellRef = useRef<HTMLDivElement | null>(null);
  const authPointerTargetRef = useRef({ x: 52, y: 28 });
  const authPointerCurrentRef = useRef({ x: 52, y: 28 });
  const authPointerRafRef = useRef<number | null>(null);
  const lastActivityPersistAtRef = useRef(0);

  const runStartupReadinessCheck = async () => {
    setStartupState("checking");
    setStartupMessage("Checking backend readiness...");
    try {
      const report = await getHealthReadiness();
      setHealth(report.status);
      if (report.ready) {
        setStartupState("ready");
        return;
      }
      setStartupState("error");
      setStartupMessage(summarizeReadinessFailure(report));
    } catch (err) {
      setHealth("offline");
      setStartupState("error");
      setStartupMessage(err instanceof Error ? err.message : "Failed to reach backend readiness endpoint.");
    }
  };

  useEffect(() => {
    void runStartupReadinessCheck();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const session = readAuthSessionFromStorage();
    if (!session) {
      return;
    }
    if (isAuthSessionExpired(session)) {
      clearAuthSessionFromStorage();
      setAuthNotice("Session expired. Please sign in again.");
      return;
    }
    writeAuthSessionToStorage(withSessionActivity(session));
    setAuthToken(session.user.access_token);
    setAuthUser(session.user);
  }, []);

  useEffect(() => {
    setAuthFailureHandler((message: string) => {
      setAuthToken(null);
      setAuthUser(null);
      clearAuthSessionFromStorage();
      setAuthNotice(message || "Session expired. Please sign in again.");
    });
    return () => {
      setAuthFailureHandler(null);
    };
  }, []);

  const handleAuthenticated = (user: AuthUser) => {
    setAuthUser(user);
    setAuthToken(user.access_token);
    setAuthNotice(null);
    writeAuthSessionToStorage(buildAuthSession(user));
    lastActivityPersistAtRef.current = Date.now();
    setActiveView("dashboard");
    setJobFilesFocusId(null);
  };

  const handleLogout = (notice?: string) => {
    if (authUser?.access_token) {
      void logoutSession().catch(() => undefined);
    }
    setAuthToken(null);
    setAuthUser(null);
    clearAuthSessionFromStorage();
    setAuthNotice(notice ?? null);
    setJobFilesFocusId(null);
  };

  const openJobFilesForJob = (jobId: number) => {
    setJobFilesFocusId(jobId);
    setActiveView("jobfiles");
  };

  const openBiddingWorkspace = (mode: "resume" | "new") => {
    setBiddingEntryMode(mode);
    setActiveView("bidding");
  };

  useEffect(() => {
    if (!authUser) {
      return;
    }

    const persistActivity = () => {
      const nowMs = Date.now();
      if (nowMs - lastActivityPersistAtRef.current < AUTH_ACTIVITY_PERSIST_MS) {
        return;
      }
      const session = readAuthSessionFromStorage();
      if (!session) {
        return;
      }
      writeAuthSessionToStorage(withSessionActivity(session, nowMs));
      lastActivityPersistAtRef.current = nowMs;
    };

    const onActivity = () => persistActivity();
    const activityEvents: Array<keyof WindowEventMap> = [
      "pointerdown",
      "pointermove",
      "keydown",
      "scroll",
      "touchstart",
    ];
    activityEvents.forEach((eventName) => {
      window.addEventListener(eventName, onActivity, { passive: true });
    });

    const intervalId = window.setInterval(() => {
      const session = readAuthSessionFromStorage();
      if (!session || isAuthSessionExpired(session)) {
        handleLogout("Session expired. Please sign in again.");
      }
    }, 15_000);

    return () => {
      window.clearInterval(intervalId);
      activityEvents.forEach((eventName) => {
        window.removeEventListener(eventName, onActivity);
      });
    };
  }, [authUser]);

  useEffect(() => {
    if (authUser) {
      if (authPointerRafRef.current !== null) {
        window.cancelAnimationFrame(authPointerRafRef.current);
        authPointerRafRef.current = null;
      }
      return;
    }

    const step = () => {
      const shell = authShellRef.current;
      if (shell) {
        const target = authPointerTargetRef.current;
        const current = authPointerCurrentRef.current;
        current.x += (target.x - current.x) * 0.16;
        current.y += (target.y - current.y) * 0.16;
        shell.style.setProperty("--auth-pointer-x", `${current.x.toFixed(2)}%`);
        shell.style.setProperty("--auth-pointer-y", `${current.y.toFixed(2)}%`);
      }
      authPointerRafRef.current = window.requestAnimationFrame(step);
    };

    authPointerRafRef.current = window.requestAnimationFrame(step);
    return () => {
      if (authPointerRafRef.current !== null) {
        window.cancelAnimationFrame(authPointerRafRef.current);
        authPointerRafRef.current = null;
      }
    };
  }, [authUser]);

  const handleAuthPointerMove = (event: MouseEvent<HTMLDivElement>) => {
    const rect = event.currentTarget.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) {
      return;
    }
    const x = ((event.clientX - rect.left) / rect.width) * 100;
    const y = ((event.clientY - rect.top) / rect.height) * 100;
    authPointerTargetRef.current = { x, y };
  };

  const resetAuthPointer = () => {
    authPointerTargetRef.current = { x: 52, y: 28 };
  };
  const healthLabel = health === "ok" ? "ready" : health;

  if (startupState !== "ready") {
    return (
      <div
        ref={authShellRef}
        className="auth-only-shell"
        onMouseMove={handleAuthPointerMove}
        onMouseLeave={resetAuthPointer}
      >
        <AuthNetworkBackground />
        <main className="content auth-content">
          <header className="topbar">
            <div className="status-pill">API: {healthLabel}</div>
          </header>
          <section className="auth-shell">
            <article className={`panel auth-card${startupState === "error" ? " error-panel" : ""}`}>
              <h2>{startupState === "checking" ? "Starting backend..." : "Backend not ready"}</h2>
              <p>
                {startupState === "checking"
                  ? "Waiting for /health/ready before enabling the app."
                  : startupMessage}
              </p>
              {startupState === "error" ? (
                <button
                  className="nav-item primary-action"
                  type="button"
                  onClick={() => void runStartupReadinessCheck()}
                >
                  Retry Readiness Check
                </button>
              ) : null}
            </article>
          </section>
        </main>
      </div>
    );
  }

  if (!authUser) {
    return (
      <div
        ref={authShellRef}
        className="auth-only-shell"
        onMouseMove={handleAuthPointerMove}
        onMouseLeave={resetAuthPointer}
      >
        <AuthNetworkBackground />
        <main className="content auth-content">
          <header className="topbar">
            <div className="status-pill">API: {healthLabel}</div>
          </header>
          <AuthView onAuthenticated={handleAuthenticated} sessionNotice={authNotice} />
        </main>
      </div>
    );
  }

  return (
    <div className={`app-shell${isSidebarCollapsed ? " sidebar-collapsed" : ""}`}>
      <aside className="sidebar">
        <AuthNetworkBackground />
        <div className="sidebar-brand-row">
          {!isSidebarCollapsed && <h1>BidMotive</h1>}
          <button
            className="sidebar-toggle"
            type="button"
            onClick={() => setIsSidebarCollapsed((prev) => !prev)}
            aria-label={isSidebarCollapsed ? "Expand navigation sidebar" : "Collapse navigation sidebar"}
          >
            <span className="sidebar-toggle-lines" aria-hidden="true">
              <span />
              <span />
              <span />
            </span>
          </button>
        </div>
        <nav className="sidebar-nav">
          {navItems.map((item) => (
            <button
              key={item.key}
              className={`nav-item${activeView === item.key ? " active" : ""}`}
              onClick={() => {
                if (item.key === "bidding") {
                  openBiddingWorkspace("resume");
                  return;
                }
                navigate(item.key);
              }}
              title={isSidebarCollapsed ? item.label : undefined}
              type="button"
            >
              <span className="nav-icon" aria-hidden="true">{item.icon}</span>
              <span className="nav-label">{item.label}</span>
            </button>
          ))}
          <div className="sidebar-nav-spacer" />
          <button
            className={`nav-item${activeView === settingsNavItem.key ? " active" : ""}`}
            onClick={() => setActiveView(settingsNavItem.key)}
            title={isSidebarCollapsed ? settingsNavItem.label : undefined}
            type="button"
          >
            <span className="nav-icon" aria-hidden="true">{settingsNavItem.icon}</span>
            <span className="nav-label">{settingsNavItem.label}</span>
          </button>
        </nav>
      </aside>
      <main className="content">
        <header className="topbar">
          <button className="nav-item compact logout-button" type="button" onClick={() => handleLogout()}>
            Logout
          </button>
        </header>

        {activeView === "dashboard" ? (
          <DashboardView
            onOpenJobs={(selection) => {
              setJobsSelection(selection);
              setActiveView("jobs");
            }}
            onOpenCalendar={(date, mode) => {
              setDashboardCalendar({ date, mode });
              setActiveView("calendar");
            }}
            onCreateBidding={() => openBiddingWorkspace("new")}
            onResumeBidding={() => openBiddingWorkspace("resume")}
            userId={authUser.user_id}
          />
        ) : null}
        {activeView === "bidding" ? (
          <BiddingView
            userId={authUser.user_id}
            onOpenJobs={() => navigate("jobs")}
            restoreDraftOnMount={biddingEntryMode === "resume"}
          />
        ) : null}
        {activeView === "jobs" ? <JobsView userId={authUser.user_id} selection={jobsSelection} onClearSelection={() => setJobsSelection({})} onOpenJobFiles={openJobFilesForJob} /> : null}
        {activeView === "jobfiles" ? <JobFilesView userId={authUser.user_id} initialJobId={jobFilesFocusId} /> : null}
        {activeView === "calendar" ? (
          <CalendarView
            userId={authUser.user_id}
            onNavigate={navigate}
            initialSchedule={dashboardCalendar}
            onOpenJobFiles={openJobFilesForJob}
          />
        ) : null}
        {activeView === "reports" ? <ReportsInsightsView userId={authUser.user_id} onNavigate={navigate} /> : null}
        {activeView === "settings" ? <SettingsView userId={authUser.user_id} username={authUser.username} /> : null}
      </main>
    </div>
  );
}

export default App;
