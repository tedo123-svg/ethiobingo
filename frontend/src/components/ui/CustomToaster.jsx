'use client';
import { usePathname } from 'next/navigation';
import { Toaster, ToastBar, toast } from 'react-hot-toast';
import { FaTimes } from 'react-icons/fa';

export default function CustomToaster() {
  const pathname = usePathname();
  const isInGame = pathname?.startsWith('/game') || pathname?.startsWith('/keno');

  // Do not pop up toast notifications during Bingo or Keno gameplay
  if (isInGame) return null;

  return (
    <Toaster
      position="top-right"
      toastOptions={{
        duration: 4000,
        style: {
          background: '#0a1942',
          color: '#fff',
          border: '1px solid rgba(251,191,36,0.3)',
          borderRadius: '12px',
        },
        success: { iconTheme: { primary: '#10b981', secondary: '#fff' } },
        error: { iconTheme: { primary: '#ef4444', secondary: '#fff' } },
      }}
    >
      {(t) => (
        <ToastBar toast={t}>
          {({ icon, message }) => (
            <div className="flex items-center gap-2">
              {icon}
              <div className="text-sm">{message}</div>
              {t.type !== 'loading' && (
                <button
                  type="button"
                  onClick={() => toast.dismiss(t.id)}
                  className="ml-1 p-1 rounded-md text-gray-400 hover:text-white hover:bg-white/10 transition-colors flex-shrink-0"
                  aria-label="Dismiss notification"
                >
                  <FaTimes size={12} />
                </button>
              )}
            </div>
          )}
        </ToastBar>
      )}
    </Toaster>
  );
}
