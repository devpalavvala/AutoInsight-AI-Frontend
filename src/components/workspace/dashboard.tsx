import { useState } from "react";
import { Link } from "@tanstack/react-router";
import {
  ArrowRight,
  ArrowUpRight,
  BrainCircuit,
  CalendarDays,
  ChartNoAxesCombined,
  ChevronDown,
  CircleHelp,
  Clock3,
  CloudUpload,
  Database,
  FileSpreadsheet,
  HardDrive,
  Layers3,
  Plus,
  Sparkles,
  WandSparkles,
  Workflow,
} from "lucide-react";
import { UploadDialog } from "./upload-dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
const stats = [
  {
    label: "Total datasets",
    icon: Database,
    caption: "Your data, in one place",
    className: "violet",
  },
  {
    label: "Trained models",
    icon: BrainCircuit,
    caption: "From data to predictions",
    className: "blue",
  },
  {
    label: "Storage used",
    icon: HardDrive,
    caption: "Dataset storage overview",
    className: "amber",
  },
  {
    label: "Generated reports",
    icon: FileSpreadsheet,
    caption: "Insights worth sharing",
    className: "mint",
  },
];
export function Dashboard() {
  const [upload, setUpload] = useState(false);
  const [period, setPeriod] = useState("30");
  return (
    <>
      <div className="page-heading">
        <div>
          <div className="eyebrow">
            <span className="status-dot" /> YOUR INTELLIGENCE WORKSPACE
          </div>
          <h1>
            A clearer view of your data<span className="heading-dot">.</span>
          </h1>
          <p>Everything you need to turn raw data into real understanding.</p>
        </div>
        <button className="primary-button" onClick={() => setUpload(true)}>
          <Plus size={17} /> Upload dataset
        </button>
      </div>
      <section className="welcome-banner">
        <div className="welcome-content">
          <span className="banner-label">
            <Sparkles size={14} /> FROM DATA TO DISCOVERY
          </span>
          <h2>Your next insight starts here.</h2>
          <p>
            Upload a dataset. Uncover patterns. Build smarter models.
            <br />
            Let AI help you see the bigger picture.
          </p>
          <button className="banner-button" onClick={() => setUpload(true)}>
            Explore your data <ArrowRight size={16} />
          </button>
        </div>
        <div className="intelligence-art" aria-hidden="true">
          <div className="orbit orbit-one" />
          <div className="orbit orbit-two" />
          <div className="orbit orbit-three" />
          <div className="art-center">
            <Layers3 size={37} />
          </div>
          <span className="art-node node-one">
            <Database size={23} />
          </span>
          <span className="art-node node-two">
            <BrainCircuit size={24} />
          </span>
          <span className="art-node node-three">
            <ChartNoAxesCombined size={24} />
          </span>
          <span className="art-spark spark-one">✦</span>
          <span className="art-spark spark-two">✦</span>
          <span className="art-dot dot-one" />
          <span className="art-dot dot-two" />
          <span className="art-dot dot-three" />
        </div>
      </section>
      <div className="section-heading overview-heading">
        <h2>
          Workspace at a glance <span className="subtle-label">Live overview</span>
        </h2>
        <div className="period-control">
          <CalendarDays size={15} />
          <Select value={period} onValueChange={setPeriod}>
            <SelectTrigger aria-label="Overview time period">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="7">Last 7 days</SelectItem>
              <SelectItem value="30">Last 30 days</SelectItem>
              <SelectItem value="90">Last 90 days</SelectItem>
            </SelectContent>
          </Select>
        </div>
      </div>
      <section className="stats-grid" aria-label="Workspace statistics">
        {stats.map((stat) => (
          <article className="stat-card" key={stat.label}>
            <div className="stat-top">
              <span>{stat.label}</span>
              <span className={`stat-icon ${stat.className}`}>
                <stat.icon size={19} />
              </span>
            </div>
            <div className="stat-value">
              —<span>Awaiting data</span>
            </div>
            <div className="stat-bottom">
              <span className="status-dot neutral" />
              {stat.caption}
            </div>
          </article>
        ))}
      </section>
      <div className="dashboard-columns">
        <section className="panel dataset-panel">
          <div className="panel-heading">
            <div>
              <h2>
                Recent datasets <span className="count-badge">0</span>
              </h2>
              <p>Your latest uploads, ready for discovery.</p>
            </div>
            <Link to="/datasets" className="text-link">
              View all <ArrowUpRight size={15} />
            </Link>
          </div>
          <div className="table-header">
            <span>DATASET NAME</span>
            <span>SIZE</span>
            <span>STATUS</span>
            <span>UPLOADED</span>
          </div>
          <div className="dataset-empty">
            <div className="stacked-files" aria-hidden="true">
              <FileSpreadsheet size={30} />
            </div>
            <h3>A home for your data</h3>
            <p>
              Your datasets will appear here.
              <br />
              Add your first one to start exploring.
            </p>
            <button className="secondary-button" onClick={() => setUpload(true)}>
              <Plus size={15} /> Add your first dataset
            </button>
          </div>
          <div className="panel-foot">
            <span>
              <ShieldLabel /> CSV, XLSX and JSON supported
            </span>
            <span>Ready when you are</span>
          </div>
        </section>
        <section className="panel insights-panel">
          <div className="panel-heading">
            <div>
              <h2>
                <Sparkles size={17} className="text-primary" /> AI insights
              </h2>
              <p>A little intelligence. A lot of possibility.</p>
            </div>
            <span className="ai-badge">AI POWERED</span>
          </div>
          <div className="insight-visual" aria-hidden="true">
            <span className="insight-ring" />
            <span className="insight-ring inner" />
            <span className="insight-core">
              <WandSparkles size={29} />
            </span>
            <Sparkles className="insight-star" size={17} />
          </div>
          <h3>There’s a story in your data.</h3>
          <p>
            Discover hidden patterns, spot anomalies,
            <br />
            and get insights you can act on.
          </p>
          <Link to="/assistant" className="assistant-link">
            Meet your AI assistant <ArrowRight size={15} />
          </Link>
          <div className="insight-foot">
            <span className="status-dot neutral" /> Insights appear after dataset analysis
          </div>
        </section>
      </div>
      <section className="quick-actions">
        <div className="section-heading">
          <h2>Make your next move</h2>
          <span className="muted-text">Less setup. More discovery.</span>
        </div>
        <div className="quick-action-grid">
          {[
            {
              title: "Analyze a dataset",
              description: "Profile, clean and explore your data.",
              icon: ChartNoAxesCombined,
              path: "/analysis",
              tone: "violet",
            },
            {
              title: "Train a model",
              description: "Let AutoML do the heavy lifting.",
              icon: BrainCircuit,
              path: "/automl",
              tone: "blue",
            },
            {
              title: "Create a report",
              description: "Turn your findings into a story.",
              icon: FileSpreadsheet,
              path: "/reports",
              tone: "mint",
            },
          ].map((item) => (
            <Link to={item.path} key={item.title} className="quick-action">
              <span className={`action-icon ${item.tone}`}>
                <item.icon size={22} />
              </span>
              <div>
                <h3>{item.title}</h3>
                <p>{item.description}</p>
              </div>
              <ArrowUpRight size={17} />
            </Link>
          ))}
        </div>
      </section>
      <div className="dashboard-columns bottom-columns">
        <section className="panel models-panel">
          <div className="panel-heading">
            <div>
              <h2>Recent models</h2>
              <p>Your machine learning work, all together.</p>
            </div>
            <Link to="/automl" className="text-link">
              Open studio <ArrowUpRight size={15} />
            </Link>
          </div>
          <div className="horizontal-empty">
            <span className="empty-icon">
              <BrainCircuit size={27} />
            </span>
            <div>
              <h3>Big predictions start small.</h3>
              <p>Train your first model to bring your data to life.</p>
            </div>
            <Link to="/automl" className="secondary-button">
              Explore AutoML <ArrowRight size={14} />
            </Link>
          </div>
        </section>
        <section className="panel activity-panel">
          <div className="panel-heading">
            <div>
              <h2>Recent activity</h2>
              <p>The latest in your workspace.</p>
            </div>
            <Clock3 size={17} className="muted-text" />
          </div>
          <div className="activity-empty">
            <span className="activity-line" />
            <span className="activity-circle">
              <Workflow size={19} />
            </span>
            <div>
              <h3>A fresh start</h3>
              <p>Real activity will appear here once connected.</p>
              <span>Waiting for your backend</span>
            </div>
          </div>
        </section>
      </div>
      <div className="connection-strip">
        <span>
          <span className="status-dot neutral" />
          <strong>You’re exploring the workspace preview.</strong> Sign in to unlock
          live analytics.
        </span>
        <Link to="/settings">
          Connection details <ArrowRight size={14} />
        </Link>
      </div>
      <UploadDialog open={upload} onOpenChange={setUpload} />
    </>
  );
}
function ShieldLabel() {
  return <CloudUpload size={14} />;
}
