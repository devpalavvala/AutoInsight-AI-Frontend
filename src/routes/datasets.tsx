import { createFileRoute } from '@tanstack/react-router';
import { DatasetPage } from '@/components/workspace/tool-pages';
import { pageHead } from '@/components/workspace/navigation';
export const Route = createFileRoute('/datasets')({ head: () => pageHead('Dataset library', 'Explore dataset library in your AutoInsight AI workspace.'), component: DatasetPage });
