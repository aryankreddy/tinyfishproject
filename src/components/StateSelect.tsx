import Picker from '@/components/Picker';
import { OTHER_STATES, STATE_LAWS } from '@/lib/state-laws';

const GROUPS = [
  { options: Object.entries(STATE_LAWS).map(([value, law]) => ({ value, label: law.name })) },
  { title: 'State law not checked', options: Object.entries(OTHER_STATES).map(([value, label]) => ({ value, label })) },
];

export default function StateSelect(props: { id?: string; label?: string; value: string; onChange: (state: string) => void; className?: string; inline?: boolean }) {
  return <Picker {...props} groups={GROUPS} placeholder="Choose a state" />;
}
