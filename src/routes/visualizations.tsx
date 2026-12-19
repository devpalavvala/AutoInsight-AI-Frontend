import { createFileRoute } from '@tanstack/react-router';
import { ToolPage } from '@/components/workspace/tool-pages';
import { pageHead } from '@/components/workspace/navigation';
export const Route = createFileRoute('/visualizations')({ head: () => pageHead('Visualization studio', 'Explore visualization studio using your connected AutoInsight AI datasets.'), component: () => <ToolPage tool="visualizations"/> });
