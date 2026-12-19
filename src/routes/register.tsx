import { createFileRoute } from '@tanstack/react-router';
import { AuthPage } from '@/components/workspace/tool-pages';
import { pageHead } from '@/components/workspace/navigation';
export const Route = createFileRoute('/register')({ head: () => pageHead('Create account', 'Secure access to your AutoInsight AI analytics workspace.'), component: () => <AuthPage register={true}/> });
