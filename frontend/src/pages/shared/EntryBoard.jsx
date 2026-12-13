import { useState } from 'react';
import { FilePlus2, FileEdit } from 'lucide-react';
import { NewSupportEntry } from '../team/NewSupportEntry';
import { UpdateTicket } from '../team/UpdateTicket';

export function EntryBoard() {
  const [mode, setMode] = useState('new'); // 'new' | 'update'

  return (
    <div className="max-w-[1440px] mx-auto space-y-4">
      {/* Compact Single-Row Header & Sub-Tab Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-2xl font-bold text-[#141414] tracking-tight">Data Management</h2>
          <p className="text-sm text-[#57534E]">
            Log a new application entry or update an existing application record.
          </p>
        </div>

        <div className="inline-flex items-center gap-1 bg-[#EFE9DD] p-1 rounded-full border border-[#DFD6C5]">
          <button
            type="button"
            onClick={() => setMode('new')}
            className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-full text-xs sm:text-sm font-semibold ${
              mode === 'new'
                ? 'bg-[#141414] text-[#FAF7F2]'
                : 'text-[#44403C] hover:text-[#141414]'
            }`}
          >
            <FilePlus2 className="h-4 w-4" />
            New Entry
          </button>

          <button
            type="button"
            onClick={() => setMode('update')}
            className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-full text-xs sm:text-sm font-semibold ${
              mode === 'update'
                ? 'bg-[#141414] text-[#FAF7F2]'
                : 'text-[#44403C] hover:text-[#141414]'
            }`}
          >
            <FileEdit className="h-4 w-4" />
            Update Existing
          </button>
        </div>
      </div>

      {/* Active Form Workspace */}
      <div>
        {mode === 'new' ? <NewSupportEntry /> : <UpdateTicket />}
      </div>
    </div>
  );
}
