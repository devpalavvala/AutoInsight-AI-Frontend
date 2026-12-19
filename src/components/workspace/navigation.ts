import {
  LayoutDashboard,
  Database,
  ChartNoAxesCombined,
  ChartColumnIncreasing,
  ScanLine,
  BrainCircuit,
  TrendingUp,
  Sparkles,
  Bot,
  FileText,
  Settings,
} from "lucide-react";
export const navigation = [
  { label: "Overview", path: "/", icon: LayoutDashboard, group: "WORKSPACE" },
  { label: "Datasets", path: "/datasets", icon: Database, group: "WORKSPACE" },
  { label: "Data analysis", path: "/analysis", icon: ChartNoAxesCombined, group: "WORKSPACE" },
  {
    label: "Visualizations",
    path: "/visualizations",
    icon: ChartColumnIncreasing,
    group: "WORKSPACE",
  },
  { label: "Pattern intelligence", path: "/patterns", icon: ScanLine, group: "INTELLIGENCE" },
  { label: "AutoML studio", path: "/automl", icon: BrainCircuit, group: "INTELLIGENCE" },
  { label: "Forecasting", path: "/forecasting", icon: TrendingUp, group: "INTELLIGENCE" },
  { label: "AI assistant", path: "/assistant", icon: Sparkles, group: "INTELLIGENCE" },
  { label: "AI Analyst", path: "/analyst", icon: Bot, group: "INTELLIGENCE" },
  { label: "Reports", path: "/reports", icon: FileText, group: "MANAGE" },
  { label: "Settings", path: "/settings", icon: Settings, group: "MANAGE" },
] as const;
export function pageHead(title: string, description: string) {
  return {
    meta: [
      { title: `${title} · AutoInsight AI` },
      { name: "description", content: description },
      { property: "og:title", content: `${title} · AutoInsight AI` },
      { property: "og:description", content: description },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  };
}
