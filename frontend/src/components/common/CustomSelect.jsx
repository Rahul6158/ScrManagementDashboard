import { useEffect, useRef, useState } from 'react';
import { ChevronDown, Check } from 'lucide-react';

export function CustomSelect({
  value,
  onChange,
  options = [],
  placeholder = 'Select an option',
  hasError = false,
  allowEmpty = true,
}) {
  const [open, setOpen] = useState(false);
  const [alignRight, setAlignRight] = useState(false);
  const containerRef = useRef(null);

  const toggleOpen = () => {
    if (!open && containerRef.current) {
      const rect = containerRef.current.getBoundingClientRect();
      setAlignRight(window.innerWidth - rect.left < 340);
    }
    setOpen((prev) => !prev);
  };

  useEffect(() => {
    if (!open) return;
    const handleClickOutside = (e) => {
      if (containerRef.current && !containerRef.current.contains(e.target)) {
        setOpen(false);
      }
    };
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [open]);

  const normalized = options.map((opt) =>
    typeof opt === 'string' ? { value: opt, label: opt } : opt
  );
  const selectedItem = normalized.find((o) => o.value === value);

  return (
    <div className="relative" ref={containerRef}>
      <button
        type="button"
        onClick={toggleOpen}
        aria-haspopup="listbox"
        aria-expanded={open}
        className={`w-full flex items-center justify-between gap-2 rounded-lg border-[1.5px] px-3.5 py-2.5 text-[15px] font-normal text-left shadow-[inset_0_1px_2px_rgba(0,0,0,0.03)] transition-all cursor-pointer focus:outline-none ${
          hasError
            ? 'border-red-500 bg-red-50/60'
            : open
              ? 'border-blue-600 bg-white ring-2 ring-blue-600/20'
              : 'border-slate-300 bg-slate-50/70 hover:border-slate-400 hover:bg-white'
        }`}
      >
        <span className={`truncate ${selectedItem ? 'text-[#141414]' : 'text-slate-400'}`}>
          {selectedItem ? selectedItem.label : placeholder}
        </span>
        <ChevronDown
          className={`h-4 w-4 text-slate-500 shrink-0 transition-transform duration-150 ${
            open ? 'rotate-180 text-blue-600' : ''
          }`}
        />
      </button>

      {open && (
        <ul
          role="listbox"
          className={`custom-scrollbar absolute ${
            alignRight ? 'right-0' : 'left-0'
          } mt-1.5 z-50 min-w-full w-max max-w-[min(340px,calc(100vw-2rem))] max-h-80 overflow-y-auto rounded-xl bg-white border border-slate-200 shadow-[0_12px_32px_rgba(15,23,42,0.14)] py-1.5 pr-1`}
        >
          {allowEmpty && (
            <li
              role="option"
              aria-selected={!value}
              onClick={() => {
                onChange('');
                setOpen(false);
              }}
              className={`px-3.5 py-2 text-sm cursor-pointer flex items-center justify-between gap-2 transition-colors ${
                !value
                  ? 'bg-slate-100 text-[#141414] font-medium'
                  : 'text-slate-400 hover:bg-slate-50'
              }`}
            >
              <span className="whitespace-normal leading-snug">{placeholder}</span>
            </li>
          )}
          {normalized.map((opt) => {
            const isSelected = opt.value === value;
            return (
              <li
                key={opt.value}
                role="option"
                aria-selected={isSelected}
                onClick={() => {
                  onChange(opt.value);
                  setOpen(false);
                }}
                className={`px-3.5 py-2 text-sm cursor-pointer flex items-center justify-between gap-3 transition-colors ${
                  isSelected
                    ? 'bg-blue-50 text-blue-700 font-medium'
                    : 'text-[#141414] hover:bg-slate-50'
                }`}
              >
                <span className="whitespace-normal leading-snug">{opt.label}</span>
                {isSelected && <Check className="h-4 w-4 text-blue-600 shrink-0" />}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
