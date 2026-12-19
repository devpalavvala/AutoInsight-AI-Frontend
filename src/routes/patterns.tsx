import { createFileRoute } from '@tanstack/react-router';
import { ToolPage } from '@/components/workspace/tool-pages';
import { pageHead } from '@/components/workspace/navigation';
export const Route = createFileRoute('/patterns')({ head: () => pageHead('Pattern intelligence', 'Explore pattern intelligence using your connected AutoInsight AI datasets.'), component: () => <ToolPage tool="patterns"/> });
