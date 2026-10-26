import { useMemo } from 'react';
import { AetherIcon, HistoryPanel } from '@aether/ui';
import type { Project } from './model';

export function describeCircuitEdit(before: Project, after: Project) {
  const added = after.parts.find(part => !before.parts.some(old => old.id === part.id));
  if (added) return `Add ${added.name}`;
  const removed = before.parts.find(part => !after.parts.some(next => next.id === part.id));
  if (removed) return `Remove ${removed.name}`;
  if (after.wires.length !== before.wires.length) return after.wires.length > before.wires.length ? 'Connect pins' : 'Remove wire';
  if (after.code !== before.code) return 'Edit firmware';
  const changed = after.parts.find(part => JSON.stringify(part) !== JSON.stringify(before.parts.find(old => old.id === part.id)));
  return changed ? `Edit ${changed.name}` : after.name !== before.name ? `Rename to ${after.name}` : 'Edit circuit settings';
}
const identities = new WeakMap<Project, string>();
let serial = 0;
export function IOHistoryPanel({ past, present, future, writable, onGoTo }: {
  past: Project[]; present: Project; future: Project[]; writable: boolean; onGoTo: (index: number) => void;
}) {
  const entries = useMemo(() => {
    const states = [...past, present, ...future];
    return states.slice(1).map((state, index) => {
      if (!identities.has(state)) identities.set(state, `circuit-edit-${++serial}`);
      return { id: identities.get(state)!, label: describeCircuitEdit(states[index], state), icon: <AetherIcon name="file-circuit"/>, category: 'Circuit edits',
        description: `${state.parts.length} components · ${state.wires.length} connections`, current: index + 1 === past.length, inactive: index + 1 > past.length,
        actions: [{ id: 'restore', label: 'Return to this step', disabled: !writable || index + 1 === past.length, icon: <AetherIcon name="history"/> }],
      };
    });
  }, [past, present, future, writable]);
  return <HistoryPanel embedded entries={entries} emptyMessage="Circuit edits will appear here during this session." onCommand={(id, command) => {
    const index = entries.findIndex(entry => entry.id === id);
    if (command === 'restore' && writable && index >= 0) onGoTo(index + 1);
  }}/>;
}
