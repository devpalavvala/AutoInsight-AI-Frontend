import { createFileRoute } from '@tanstack/react-router';
import { AssistantPage } from '@/components/workspace/tool-pages';
import { pageHead } from '@/components/workspace/navigation';
export const Route = createFileRoute('/assistant')({ head: () => pageHead('AI assistant', 'Explore ai assistant in your AutoInsight AI workspace.'), component: AssistantPage });
