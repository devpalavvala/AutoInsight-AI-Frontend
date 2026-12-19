import { createFileRoute } from '@tanstack/react-router';
import { ToolPage } from '@/components/workspace/tool-pages';
import { pageHead } from '@/components/workspace/navigation';
export const Route = createFileRoute('/reports')({ head: () => pageHead('Reports', 'Explore reports using your connected AutoInsight AI datasets.'), component: () => <ToolPage tool="reports"/> });
