import { CheckCircle2, Info, Sparkles } from 'lucide-react'

export interface ToastItem {
  id: number
  message: string
  tone?: 'success' | 'info' | 'accent'
}

export function ToastStack({ items }: { items: ToastItem[] }) {
  if (items.length === 0) return null
  return (
    <div
      className="fixed top-20 left-1/2 -translate-x-1/2 z-50 flex flex-col items-center gap-2 pointer-events-none px-4 w-full max-w-sm"
      role="status"
      aria-live="polite"
    >
      {items.map((item) => (
        <div
          key={item.id}
          className="surface-glass animate-pop-in flex items-center gap-2.5 px-4 py-2.5 rounded-full text-sm font-medium text-white shadow-xl"
        >
          {item.tone === 'success' ? (
            <CheckCircle2 className="w-4 h-4 text-[#a3e635] shrink-0" />
          ) : item.tone === 'accent' ? (
            <Sparkles className="w-4 h-4 text-[#fde047] shrink-0" />
          ) : (
            <Info className="w-4 h-4 text-[#38bdf8] shrink-0" />
          )}
          <span className="truncate">{item.message}</span>
        </div>
      ))}
    </div>
  )
}
