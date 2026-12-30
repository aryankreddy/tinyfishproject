'use client';

import { Select } from '@base-ui/react/select';

export interface Option {
  value: string;
  label: string;
}

interface PickerProps {
  id?: string;
  label?: string; // for screen readers, where no visible label points at the id
  value: string;
  groups: { title?: string; options: Option[] }[];
  onChange: (value: string) => void;
  placeholder?: string;
  className?: string;
  inline?: boolean; // sits in a line of text, with no box around it
}

/** The app's one dropdown. */
export default function Picker({ id, label, value, groups, onChange, placeholder, className = '', inline = false }: PickerProps) {
  const items = groups.flatMap(({ options }) => options);
  return (
    <Select.Root items={items} value={value} onValueChange={(next) => { if (next !== null) onChange(next); }} modal={false}>
      <Select.Trigger id={id} aria-label={label} className={`${inline ? 'inline-flex rounded font-medium text-ink' : 'flex h-9 justify-between rounded-lg border border-line bg-white px-3 text-left hover:border-past data-popup-open:border-past'} cursor-default items-center gap-1.5 ${className}`}>
        <Select.Value className="truncate">{(picked: string) => items.find((item) => item.value === picked)?.label || placeholder}</Select.Value>
        <Select.Icon className="text-soft"><svg width="8" height="5" viewBox="0 0 10 6" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden><path d="M1 1l4 4 4-4" /></svg></Select.Icon>
      </Select.Trigger>
      <Select.Portal>
        <Select.Positioner sideOffset={4} align="start" alignItemWithTrigger={false} className="z-20">
          <Select.Popup className="max-h-[min(22rem,var(--available-height))] min-w-(--anchor-width) origin-(--transform-origin) overflow-y-auto rounded-lg border border-line bg-white p-1 shadow-[0_8px_24px_rgb(17_17_19/0.08)] transition-[opacity,scale] duration-150 ease-out data-starting-style:scale-97 data-starting-style:opacity-0 motion-reduce:transition-none">
            {groups.map(({ title, options }, i) => (
              <Select.Group key={title ?? i}>
                {title && <Select.GroupLabel className="px-3 pt-3 pb-1 text-sm text-soft">{title}</Select.GroupLabel>}
                {options.map((option) => (
                  <Select.Item key={option.value} value={option.value} className="flex cursor-default items-center justify-between gap-6 rounded-md px-3 py-1.5 outline-none data-highlighted:bg-hover">
                    <Select.ItemText>{option.label}</Select.ItemText>
                    <Select.ItemIndicator><svg width="12" height="9" viewBox="0 0 12 9" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden><path d="M1 4.5l3.5 3.5L11 1" /></svg></Select.ItemIndicator>
                  </Select.Item>
                ))}
              </Select.Group>
            ))}
          </Select.Popup>
        </Select.Positioner>
      </Select.Portal>
    </Select.Root>
  );
}
