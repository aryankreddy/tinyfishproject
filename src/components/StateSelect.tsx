import { OTHER_STATES, STATE_LAWS } from '@/lib/state-laws';

export default function StateSelect({ id, value, onChange, className }: { id: string; value: string; onChange: (state: string) => void; className: string }) {
  return (
    <select id={id} value={value} onChange={(event) => onChange(event.target.value)} className={className}>
      {!value && <option value="">Choose a state</option>}
      <optgroup label="State law checked">
        {Object.entries(STATE_LAWS).map(([code, law]) => <option key={code} value={code}>{law.name}</option>)}
      </optgroup>
      <optgroup label="Not checked, uses each plan's own deadline">
        {Object.entries(OTHER_STATES).map(([code, name]) => <option key={code} value={code}>{name}</option>)}
      </optgroup>
    </select>
  );
}
