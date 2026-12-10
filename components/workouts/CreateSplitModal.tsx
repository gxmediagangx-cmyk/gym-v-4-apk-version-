'use client';

import React, { useState } from 'react';
import { X, Plus, Layers, Sparkles, Check } from 'lucide-react';
import { WorkoutDay, WorkoutSystem } from '@/lib/types';
import { soundManager } from '@/lib/sound';

interface CreateSplitModalProps {
  isOpen: boolean;
  onClose: () => void;
  onCreateSplit: (system: WorkoutSystem) => void;
}

interface SplitTemplate {
  id: string;
  name: string;
  description: string;
  badge: string;
  days: { title: string; description?: string; hasVariations?: boolean }[];
}

const SPLIT_TEMPLATES: SplitTemplate[] = [
  {
    id: 'ppl-3',
    name: 'Push / Pull / Legs (PPL)',
    description: 'Gold standard 3-day split separating push, pull, and lower body muscles.',
    badge: '3 Days',
    days: [
      { title: 'Push Day (Chest, Shoulders, Triceps)' },
      { title: 'Pull Day (Back, Rear Delts, Biceps)' },
      { title: 'Legs & Core (Quads, Hamstrings, Calves, Abs)' },
    ],
  },
  {
    id: 'upper-lower-4',
    name: 'Upper / Lower Split',
    description: 'High-frequency 4-day split hitting every upper and lower muscle twice weekly.',
    badge: '4 Days',
    days: [
      { title: 'Upper Body A (Chest & Back Focus)' },
      { title: 'Lower Body A (Quad & Core Focus)' },
      { title: 'Upper Body B (Shoulders & Arms Focus)' },
      { title: 'Lower Body B (Hamstring & Glute Focus)' },
    ],
  },
  {
    id: 'full-body-3',
    name: 'Full Body Foundation',
    description: 'High-efficiency 3-day split working the entire physique with balanced compound lifts.',
    badge: '3 Days',
    days: [
      { title: 'Full Body A (Chest & Quad Dominant)' },
      { title: 'Full Body B (Back & Posterior Chain)' },
      { title: 'Full Body C (Shoulders, Arms & Weakpoints)' },
    ],
  },
  {
    id: 'arnold-6',
    name: 'Arnold Antagonist Split',
    description: 'Classic bodybuilding protocol pairing opposing muscle groups for intense pump.',
    badge: '6 Days',
    days: [
      { title: 'Chest & Back (Superset Focus)' },
      { title: 'Shoulders & Arms (Biceps & Triceps)' },
      { title: 'Legs & Calves (Lower Body Mass)' },
      { title: 'Chest & Back (Hypertrophy Volume)' },
      { title: 'Shoulders & Arms (Detail & Pumps)' },
      { title: 'Legs & Abs (High-Rep Conditioning)' },
    ],
  },
  {
    id: 'custom-blank',
    name: 'Custom Blank Split',
    description: 'Start with a clean slate and add your custom workout days from scratch.',
    badge: 'Custom',
    days: [
      { title: 'Day 1: Workout Session' },
    ],
  },
];

export const CreateSplitModal: React.FC<CreateSplitModalProps> = ({
  isOpen,
  onClose,
  onCreateSplit,
}) => {
  const [selectedTemplateId, setSelectedTemplateId] = useState<string>('ppl-3');
  const [splitName, setSplitName] = useState<string>('Classic Push / Pull / Legs (PPL)');
  const [description, setDescription] = useState<string>(
    '3-day foundation split that cycles through push, pull, and leg muscles.'
  );

  if (!isOpen) return null;

  const handleSelectTemplate = (template: SplitTemplate) => {
    setSelectedTemplateId(template.id);
    setSplitName(template.name);
    setDescription(template.description);
    soundManager.playClickPop();
  };

  const handleCreate = (e: React.FormEvent) => {
    e.preventDefault();
    if (!splitName.trim()) return;

    const template =
      SPLIT_TEMPLATES.find((t) => t.id === selectedTemplateId) || SPLIT_TEMPLATES[0];

    const timestamp = Date.now();
    const days: WorkoutDay[] = template.days.map((d, idx) => ({
      id: `day-${timestamp}-${idx}-${Math.random().toString(36).substring(2, 6)}`,
      title: d.title,
      description: d.description || '',
      order: idx + 1,
      hasVariations: d.hasVariations || false,
      exercises: [],
    }));

    const newSystem: WorkoutSystem = {
      id: `system-${timestamp}-${Math.random().toString(36).substring(2, 6)}`,
      name: splitName.trim(),
      description: description.trim(),
      isCurrent: true,
      createdAt: new Date().toISOString(),
      days,
    };

    onCreateSplit(newSystem);
    soundManager.playOverloadLevelUp();
    onClose();
  };

  const selectedTemplate =
    SPLIT_TEMPLATES.find((t) => t.id === selectedTemplateId) || SPLIT_TEMPLATES[0];

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/85 backdrop-blur-md p-3.5 pb-16 sm:p-4 animate-in fade-in">
      <div className="w-full max-w-lg rounded-3xl border border-white/15 bg-[#14141a] p-5 shadow-2xl text-white max-h-[88vh] overflow-y-auto no-scrollbar">
        {/* Header */}
        <div className="flex items-center justify-between pb-3 border-b border-white/10">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#d4b26f]/15 text-[#d4b26f]">
              <Plus className="w-4 h-4 stroke-[3]" />
            </div>
            <div>
              <h3 className="text-base sm:text-lg font-bold text-white">Create New Training Split</h3>
              <p className="text-xs text-zinc-400">Add a new gym program or split system</p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="rounded-lg p-1.5 text-zinc-400 hover:text-white hover:bg-zinc-800 transition cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleCreate} className="mt-4 space-y-4">
          {/* Template Choice */}
          <div>
            <label className="text-xs sm:text-sm font-semibold text-zinc-300 block mb-2">
              Choose Split Blueprint
            </label>
            <div className="grid grid-cols-1 gap-2">
              {SPLIT_TEMPLATES.map((tmpl) => {
                const isSelected = selectedTemplateId === tmpl.id;
                return (
                  <button
                    key={tmpl.id}
                    type="button"
                    onClick={() => handleSelectTemplate(tmpl)}
                    className={`flex items-start justify-between gap-3 rounded-2xl border p-3 text-left transition active:scale-[0.99] cursor-pointer ${
                      isSelected
                        ? 'border-[#d4b26f] bg-[#d4b26f]/15 shadow-sm'
                        : 'border-white/[0.08] bg-[#181822] hover:border-white/20'
                    }`}
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-xs sm:text-sm font-bold text-white">{tmpl.name}</span>
                        <span className="rounded bg-black/60 border border-white/10 px-1.5 py-0.2 font-mono text-[10px] font-black text-[#eed891]">
                          {tmpl.badge}
                        </span>
                      </div>
                      <p className="text-xs text-zinc-400 mt-1 leading-relaxed">
                        {tmpl.description}
                      </p>
                    </div>
                    {isSelected && (
                      <div className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[#d4b26f] text-black">
                        <Check className="w-3.5 h-3.5 stroke-[3]" />
                      </div>
                    )}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Split Name Input */}
          <div>
            <label className="text-xs sm:text-sm font-semibold text-zinc-300 block mb-1">
              Split Name
            </label>
            <input
              type="text"
              value={splitName}
              onChange={(e) => setSplitName(e.target.value)}
              placeholder="e.g. 3-Day Push Pull Legs"
              required
              className="w-full rounded-xl border border-white/10 bg-zinc-950 px-3 py-2.5 text-sm sm:text-base text-white focus:border-[#d4b26f] focus:outline-none"
            />
          </div>

          {/* Description */}
          <div>
            <label className="text-xs sm:text-sm font-semibold text-zinc-300 block mb-1">
              Description / Schedule Note
            </label>
            <input
              type="text"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="e.g. High intensity focus, rest on weekends"
              className="w-full rounded-xl border border-white/10 bg-zinc-950 px-3 py-2.5 text-xs sm:text-sm text-white focus:border-[#d4b26f] focus:outline-none"
            />
          </div>

          {/* Days Preview */}
          <div className="rounded-2xl border border-white/[0.08] bg-[#181822] p-3 space-y-2">
            <span className="text-[11px] font-bold uppercase tracking-wider text-[#d4b26f] block">
              Days to be created ({selectedTemplate.days.length})
            </span>
            <div className="space-y-1.5">
              {selectedTemplate.days.map((d, i) => (
                <div
                  key={i}
                  className="flex items-center gap-2 rounded-lg bg-zinc-950/70 border border-white/[0.04] px-2.5 py-1.5 text-xs text-zinc-200"
                >
                  <span className="font-mono text-[11px] font-bold text-[#eed891] shrink-0">
                    Day {i + 1}:
                  </span>
                  <span className="truncate">{d.title}</span>
                </div>
              ))}
            </div>
            <p className="text-[11px] text-zinc-400 pt-1">
              You can add custom exercises, weights, and notes once created.
            </p>
          </div>

          {/* Actions */}
          <div className="flex items-center justify-end gap-2 pt-2 border-t border-white/10">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-white/10 bg-zinc-900 px-4 py-2.5 text-xs sm:text-sm font-semibold text-zinc-300 hover:bg-zinc-800 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="flex items-center gap-1.5 rounded-xl bg-[#d4b26f] px-5 py-2.5 text-xs sm:text-sm font-black uppercase text-black hover:bg-[#e2c487] active:scale-95 transition shadow-md cursor-pointer"
            >
              <Plus className="w-4 h-4 stroke-[3]" />
              <span>Create & Activate Split</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
