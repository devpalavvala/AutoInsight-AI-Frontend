import { createFileRoute } from '@tanstack/react-router';
import { Dashboard } from '@/components/workspace/dashboard';
import { pageHead } from '@/components/workspace/navigation';
export const Route = createFileRoute('/')({ head: () => pageHead('Overview', 'Your intelligent workspace for datasets, automated analysis and machine learning.'), component: Dashboard });
