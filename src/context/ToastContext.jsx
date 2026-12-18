import { createContext, useCallback, useContext, useMemo, useState } from 'react';
import { CircleCheck, TriangleAlert, X } from 'lucide-react';

const ToastContext = createContext(null);
let nextId = 1;

export function ToastProvider({ children }) {
  const [toasts, setToasts] = useState([]);
  const dismiss = useCallback((id) => setToasts((list) => list.filter((toast) => toast.id !== id)), []);
  const value = useMemo(() => {
    const show = (tone, message, duration) => {
      const id = nextId++;
      setToasts((list) => [...list.slice(-2), { id, tone, message }]);
      setTimeout(() => dismiss(id), duration);
    };
    return { success: (message) => show('success', message, 4500), error: (message) => show('error', message, 8000) };
  }, [dismiss]);

  return (
    <ToastContext value={value}>
      {children}
      <div className="toasts" role="status" aria-live="polite">
        {toasts.map(({ id, tone, message }) => (
          <div key={id} className={`toast toast-${tone}`}>
            {tone === 'success' ? <CircleCheck size={18} aria-hidden /> : <TriangleAlert size={18} aria-hidden />}
            <span>{message}</span>
            <button type="button" className="icon-button" aria-label="Dismiss" onClick={() => dismiss(id)}><X size={16} /></button>
          </div>
        ))}
      </div>
    </ToastContext>
  );
}

export const useToast = () => useContext(ToastContext);
