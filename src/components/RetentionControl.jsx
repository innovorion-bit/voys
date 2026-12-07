import React, { useState } from 'react';
import { Timer } from 'lucide-react';
import { toast } from 'sonner';
import { RETENTION_OPTIONS, retentionLabel, isShorterRetention } from '../utils/messageRetention';

/** Thin info line above the message list. */
export function RetentionBanner({ ttlHours }) {
  if (!ttlHours) return null;
  return (
    <div className="flex items-center justify-center gap-1.5 py-1 text-[11px] text-gray-500 border-b border-white/5 select-none flex-shrink-0">
      <Timer size={11} />
      <span>Mesajlar {retentionLabel(ttlHours)} sonra silinir</span>
    </div>
  );
}

/** Duration picker; asks for confirmation before a change that deletes older messages. */
export function RetentionSelect({ ttlHours, canEdit, onChange }) {
  const [pending, setPending] = useState(null);
  const [saving, setSaving] = useState(false);

  const save = async (hours) => {
    setSaving(true);
    try {
      await onChange(hours);
    } catch (err) {
      console.warn('Retention save error:', err);
      toast.error('Süre ayarı kaydedilemedi.');
    } finally {
      setSaving(false);
      setPending(null);
    }
  };

  const handleSelect = (e) => {
    const hours = Number(e.target.value);
    if (hours === ttlHours) {
      setPending(null);
    } else if (isShorterRetention(ttlHours, hours)) {
      setPending(hours);
    } else {
      save(hours);
    }
  };

  return (
    <div className="w-full text-xs text-gray-200">
      <div className="flex items-center justify-between gap-2">
        <span className="flex items-center gap-2.5 font-medium">
          <Timer size={15} className="text-indigo-400 flex-shrink-0" />
          Süreli mesajlar
        </span>
        {canEdit ? (
          <select
            value={pending ?? ttlHours}
            onChange={handleSelect}
            disabled={saving}
            aria-label="Süreli mesaj süresi"
            className="bg-[#1b1b21] border border-white/10 rounded-lg px-2 py-1 text-xs text-white outline-none cursor-pointer disabled:opacity-50"
          >
            {RETENTION_OPTIONS.map((o) => (
              <option key={o.hours} value={o.hours}>{o.label}</option>
            ))}
          </select>
        ) : (
          <span className="text-gray-400">{retentionLabel(ttlHours)}</span>
        )}
      </div>
      {pending !== null && (
        <div className="mt-2 space-y-2">
          <p className="text-[11px] leading-snug text-amber-300">
            Bu süreden eski mesajlar kalıcı olarak silinecek. Devam edilsin mi?
          </p>
          <div className="flex gap-2 justify-end">
            <button
              type="button"
              onClick={() => setPending(null)}
              disabled={saving}
              className="px-2.5 py-1 rounded-lg text-gray-300 hover:bg-white/10 cursor-pointer"
            >
              Vazgeç
            </button>
            <button
              type="button"
              onClick={() => save(pending)}
              disabled={saving}
              className="px-2.5 py-1 rounded-lg bg-rose-500/20 text-rose-300 hover:bg-rose-500/30 cursor-pointer"
            >
              Devam et
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
