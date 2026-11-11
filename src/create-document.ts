import { createProject } from './model';
import { EXAMPLES } from './wiring/examples';
/** The same project constructor used by IO's editor and template browser. */
export function createDocument(name: string, blank = true, example?: string): File {
  const base = name.trim().replace(/\.aetherio$/i, '').trim();
  if (!base) throw new Error('Enter a circuit name.');
  const project = createProject(base, blank);
  const made = EXAMPLES.find((e) => e.id === example);
  if (made) project[made.section ?? "diagram"] = made.make();
  return new File([JSON.stringify(project)], `${base}.aetherio`, { type: 'application/json' });
}
