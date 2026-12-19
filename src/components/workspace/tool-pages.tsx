import { useState, type ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import {
  ArrowRight,
  BrainCircuit,
  ChartColumnIncreasing,
  ChartNoAxesCombined,
  Check,
  CloudUpload,
  Database,
  FileText,
  Info,
  LockKeyhole,
  PlugZap,
  Search,
  Send,
  Settings2,
  Sparkles,
  TrendingUp,
} from "lucide-react";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { UploadDialog } from "./upload-dialog";
import { getApiConfig } from "@/lib/api/client";
export function PageTitle({
  label,
  title,
  description,
  children,
}: {
  label: string;
  title: string;
  description: string;
  children?: ReactNode;
}) {
  return (
    <div className="page-heading">
      <div>
        <div className="eyebrow">{label}</div>
        <h1>
          {title}
          <span className="heading-dot">.</span>
        </h1>
        <p>{description}</p>
      </div>
      {children}
    </div>
  );
}
export function ConnectionNotice() {
  return (
    <div className="connection-strip">
      <span>
        <PlugZap size={17} />
        <strong>Sign in to your account</strong> to use live datasets and analytics.
      </span>
      <Link to="/settings">
        View details <ArrowRight size={15} />
      </Link>
    </div>
  );
}
export function DatasetPage() {
  const [upload, setUpload] = useState(false);
  const [search, setSearch] = useState("");
  const [format, setFormat] = useState("all");
  return (
    <>
      <PageTitle
        label="YOUR DATA FOUNDATION"
        title="Dataset library"
        description="Bring your data together. Make room for discovery."
      >
        <button className="primary-button" onClick={() => setUpload(true)}>
          <CloudUpload size={17} /> Upload dataset
        </button>
      </PageTitle>
      <ConnectionNotice />
      <div className="panel dataset-library">
        <div className="library-toolbar">
          <div className="search-field">
            <Search size={17} />
            <Input
              placeholder="Search datasets..."
              aria-label="Search datasets"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
          <Select value={format} onValueChange={setFormat}>
            <SelectTrigger aria-label="Dataset format" className="w-36">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All formats</SelectItem>
              <SelectItem value="csv">CSV</SelectItem>
              <SelectItem value="xlsx">XLSX</SelectItem>
              <SelectItem value="json">JSON</SelectItem>
            </SelectContent>
          </Select>
        </div>
        <div className="table-header">
          <span>DATASET NAME</span>
          <span>SIZE</span>
          <span>STATUS</span>
          <span>UPLOADED</span>
        </div>
        <div className="large-empty">
          <span className="empty-icon">
            <Database size={31} />
          </span>
          <h2>{search ? "No matching datasets" : "Great insights need a starting point"}</h2>
          <p>
            {search
              ? `No connected datasets match “${search}”.`
              : "Upload your first dataset to explore its columns, inspect metadata and discover what’s inside."}
          </p>
          <button className="primary-button" onClick={() => setUpload(true)}>
            <CloudUpload size={17} /> Choose a dataset
          </button>
          <span className="empty-caption">CSV, XLSX and JSON · No data sent until connected</span>
        </div>
      </div>
      <UploadDialog open={upload} onOpenChange={setUpload} />
    </>
  );
}
const tools = {
  analysis: {
    label: "UNDERSTAND YOUR DATA",
    title: "Data analysis",
    description: "A closer look at every column, value and possibility.",
    icon: ChartNoAxesCombined,
    tabs: ["Overview", "Data profiling", "Data cleaning", "Statistics", "Correlations"],
    empty: "Your data has a story to tell",
    detail:
      "Choose a connected dataset to profile columns, inspect missing values, detect duplicates and explore statistics.",
  },
  visualizations: {
    label: "SEE THE BIGGER PICTURE",
    title: "Visualization studio",
    description: "Turn rows and columns into something that clicks.",
    icon: ChartColumnIncreasing,
    tabs: ["Distribution", "Scatter plot", "Correlation", "Box plot", "Categories"],
    empty: "Make your data visible",
    detail:
      "Charts will use actual visualization data from your backend. Select a dataset to get started.",
  },
  patterns: {
    label: "FIND THE UNEXPECTED",
    title: "Pattern intelligence",
    description: "Uncover the signals hiding beneath the surface.",
    icon: Sparkles,
    tabs: ["Patterns", "Anomalies", "Outliers", "Automated insights"],
    empty: "Discover what stands out",
    detail:
      "Connected datasets unlock pattern detection, anomaly exploration and AI-powered insights supported by your API.",
  },
  automl: {
    label: "PREDICTIONS, WITHOUT THE GUESSWORK",
    title: "AutoML studio",
    description: "From a target column to your next best model.",
    icon: BrainCircuit,
    tabs: [
      "Training",
      "Model comparison",
      "Evaluation",
      "Explainability",
      "Saved models",
      "Predictions",
    ],
    empty: "Build your first intelligent model",
    detail:
      "Choose a dataset and target column to detect the task, train models and compare real evaluation metrics.",
  },
  forecasting: {
    label: "LOOK AHEAD WITH CONFIDENCE",
    title: "Forecasting studio",
    description: "Understand the past. Get a clearer view of what’s next.",
    icon: TrendingUp,
    tabs: ["Forecast", "Time-series analysis", "Configuration"],
    empty: "What comes next?",
    detail:
      "Select a time-series dataset to configure forecasts and view actual predictions with intervals when supported.",
  },
  reports: {
    label: "INSIGHTS WORTH SHARING",
    title: "Reports",
    description: "Give your discoveries a home outside the workspace.",
    icon: FileText,
    tabs: ["Saved reports", "Generate report"],
    empty: "Your findings, beautifully packaged",
    detail:
      "Generate PDF, Excel and HTML reports through your existing backend, with authenticated downloads.",
  },
};
export type Tool = keyof typeof tools;
export function ToolPage({ tool }: { tool: Tool }) {
  const data = tools[tool];
  const [tab, setTab] = useState<string>(data.tabs[0] ?? "Overview");
  return (
    <>
      <PageTitle label={data.label} title={data.title} description={data.description} />
      <ConnectionNotice />
      <div className="tool-toolbar">
        <div>
          <Database size={17} />
          <span>Select a dataset to begin</span>
        </div>
        <button className="secondary-button" disabled>
          No datasets connected
        </button>
      </div>
      <div className="tool-tabs" role="tablist" aria-label={`${data.title} sections`}>
        {data.tabs.map((item) => (
          <button
            key={item}
            role="tab"
            aria-selected={tab === item}
            onClick={() => setTab(item)}
            className={tab === item ? "selected" : ""}
          >
            {item}
          </button>
        ))}
      </div>
      <section className="panel large-empty tool-empty" role="tabpanel" aria-label={tab}>
        <span className="empty-icon">
          <data.icon size={34} />
        </span>
        <span className="mini-label">{tab}</span>
        <h2>{data.empty}</h2>
        <p>{data.detail}</p>
        <Link to="/datasets" className="primary-button">
          Explore datasets <ArrowRight size={16} />
        </Link>
        <span className="empty-caption">
          <LockKeyhole size={13} /> Available after backend connection
        </span>
      </section>
      <div className="tool-info">
        <Info size={16} />
        <span>
          Feature availability will be verified against your existing API. No simulated results are
          shown.
        </span>
      </div>
    </>
  );
}
export function AssistantPage() {
  const [prompt, setPrompt] = useState("");
  return (
    <>
      <PageTitle
        label="A LITTLE HELP. A LOT OF INSIGHT."
        title="Your AI assistant"
        description="Ask better questions. Find deeper understanding."
      />
      <ConnectionNotice />
      <section className="panel assistant-workspace">
        <div className="assistant-top">
          <span>
            <span className="assistant-small-icon">
              <Sparkles size={17} />
            </span>
            AutoInsight assistant
          </span>
          <span className="preview-badge">Waiting for connection</span>
        </div>
        <div className="assistant-welcome">
          <span className="assistant-big-icon">
            <Sparkles size={35} />
          </span>
          <h2>What would you like to discover?</h2>
          <p>
            Your dataset-aware thinking partner.
            <br />
            Grounded in your data, powered by your existing AI backend.
          </p>
          <div className="suggestion-grid">
            {[
              "Summarize my dataset",
              "Find patterns and anomalies",
              "Which model should I try?",
              "Explain my data quality",
            ].map((text) => (
              <button key={text} onClick={() => setPrompt(text)}>
                {text}
                <ArrowRight size={15} />
              </button>
            ))}
          </div>
        </div>
        <div className="chat-input">
          <textarea
            aria-label="Message your AI assistant"
            placeholder="Ask a question about your data..."
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
          />
          <button className="primary-button" aria-label="Send message" disabled>
            <Send size={18} />
          </button>
        </div>
        <p className="chat-disclaimer">Sign in and select a dataset to start a conversation.</p>
      </section>
    </>
  );
}
export function SettingsPage() {
  return (
    <>
      <PageTitle
        label="MAKE IT YOURS"
        title="Workspace settings"
        description="Your account, preferences and connection details."
      />
      <div className="settings-grid">
        <section className="panel settings-card">
          <h2>
            <PlugZap size={19} /> Account connection
          </h2>
          <p>
            AutoInsight AI connects to your analytics service through a secure server-side
            connection. Sign in to enable live datasets and analytics.
          </p>
          <div className="settings-status">
            <span className={`status-dot ${getApiConfig().token ? "" : "neutral"}`} />{" "}
            {getApiConfig().token ? "Signed in" : "Not signed in"}
          </div>
          <Link to={getApiConfig().token ? "/" : "/login"} className="secondary-button">
            {getApiConfig().token ? "Open workspace" : "Sign in"} <ArrowRight size={15} />
          </Link>
        </section>
        <div>
          <section className="panel settings-card">
            <h2>
              <Settings2 size={19} /> Profile & account
            </h2>
            <p>Your profile and preferences will use your existing backend.</p>
            <div className="profile-preview">
              <span className="user-avatar">W</span>
              <div>
                <strong>Workspace visitor</strong>
                <span>Not signed in</span>
              </div>
            </div>
            <Link to="/login" className="secondary-button">
              Sign in to your account <ArrowRight size={15} />
            </Link>
          </section>
          <section className="panel settings-card security-card">
            <h2>
              <LockKeyhole size={19} /> Secure by design
            </h2>
            <p>
              Private provider keys stay out of the frontend. Account access and authenticated
              operations will use your existing API.
            </p>
            <div className="security-feature">
              <Check size={15} /> No fabricated analytics
            </div>
            <div className="security-feature">
              <Check size={15} /> No replacement backend
            </div>
            <div className="security-feature">
              <Check size={15} /> No files sent in preview
            </div>
          </section>
        </div>
      </div>
    </>
  );
}
export function AuthPage({ register = false }: { register?: boolean }) {
  return (
    <div className="auth-page">
      <div className="auth-story">
        <Link to="/" className="auth-brand">
          AutoInsight <span>AI</span>
        </Link>
        <div>
          <span className="banner-label">
            <Sparkles size={15} /> INTELLIGENCE STARTS HERE
          </span>
          <h1>
            Your data.
            <br />A world of possibility.
          </h1>
          <p>One workspace to explore, understand and unlock the intelligence in your data.</p>
          <div className="auth-orbit">
            <BrainCircuit size={80} />
          </div>
        </div>
        <span>Designed for discovery.</span>
      </div>
      <div className="auth-form">
        <Link to="/" className="text-link">
          ← Back to workspace preview
        </Link>
        <span className="empty-icon">
          <LockKeyhole size={28} />
        </span>
        <h2>{register ? "Start your next discovery" : "Welcome back"}</h2>
        <p>
          {register
            ? "Create your AutoInsight AI account."
            : "Sign in to your analytics workspace."}
        </p>
        <form onSubmit={(e) => e.preventDefault()}>
          {register && (
            <>
              <label htmlFor="display-name">Display name</label>
              <Input id="display-name" autoComplete="name" placeholder="Your name" />
            </>
          )}
          <label htmlFor="email">Email address</label>
          <Input id="email" type="email" autoComplete="email" placeholder="you@company.com" />
          <label htmlFor="password">Password</label>
          <Input
            id="password"
            type="password"
            autoComplete={register ? "new-password" : "current-password"}
            placeholder="Enter your password"
          />
          <button className="primary-button" disabled>
            {register ? "Create account" : "Sign in"}
            <ArrowRight size={16} />
          </button>
        </form>
        <div className="connection-notice">
          <PlugZap size={18} />
          <span>
            Sign-in will be enabled after your existing authentication API is connected. No
            credentials are sent.
          </span>
        </div>
        {register && (
          <p className="verification-note">
            If your existing backend requires email verification, confirm your email using the link
            it sends before signing in.
          </p>
        )}
        <p className="auth-switch">
          {register ? "Already have an account?" : "New to AutoInsight?"}{" "}
          <Link to={register ? "/login" : "/register"}>
            {register ? "Sign in" : "Create an account"}
          </Link>
        </p>
      </div>
    </div>
  );
}
