import { Toaster as Sonner } from 'sonner';
import { useTheme } from '@/components/Theme';

export function Toaster() {
  const { theme } = useTheme();
  return (
    <Sonner
      theme={theme}
      position="top-right"
      toastOptions={{
        style: {
          background: 'var(--color-panel)',
          color: 'var(--color-paper)',
          border: '1px solid var(--color-line)',
          borderRadius: '14px',
          boxShadow: 'var(--shadow-pop)',
          fontFamily: 'var(--font-sans)',
        },
      }}
    />
  );
}
