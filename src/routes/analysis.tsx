import { createFileRoute } from '@tanstack/react-router';
import { ToolPage } from '@/components/workspace/tool-pages';
import { pageHead } from '@/components/workspace/navigation';
export const Route = createFileRoute('/analysis')({ head: () => pageHead('Data analysis', 'Explore data analysis using your connected AutoInsight AI datasets.'), component: () => <ToolPage tool="analysis"/> });
