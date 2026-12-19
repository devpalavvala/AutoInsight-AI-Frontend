import { createFileRoute } from '@tanstack/react-router';
import { ToolPage } from '@/components/workspace/tool-pages';
import { pageHead } from '@/components/workspace/navigation';
export const Route = createFileRoute('/automl')({ head: () => pageHead('AutoML studio', 'Explore automl studio using your connected AutoInsight AI datasets.'), component: () => <ToolPage tool="automl"/> });
