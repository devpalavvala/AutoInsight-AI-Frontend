import { createFileRoute } from '@tanstack/react-router';
import { ToolPage } from '@/components/workspace/tool-pages';
import { pageHead } from '@/components/workspace/navigation';
export const Route = createFileRoute('/forecasting')({ head: () => pageHead('Forecasting studio', 'Explore forecasting studio using your connected AutoInsight AI datasets.'), component: () => <ToolPage tool="forecasting"/> });
