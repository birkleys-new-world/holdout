// Placeholder: replaced by the real story.
import type { Doc, Ending } from './story.ts';
export const DOCS: Doc[] = [
  { id: 'a', act: 1, form: 'note', title: 'A', by: 'X', text: 'a', at: ['store'] },
  { id: 'b', act: 1, form: 'note', title: 'B', by: 'X', text: 'b', at: ['police'], needs: ['a'], choice: { q: 'q', opts: [{ label: 'yes', set: { yes: 1 }, text: 'ok' }, { label: 'no', set: {}, text: 'ok' }] } },
  { id: 'c', act: 2, form: 'tape', title: 'C', by: 'X', text: 'c', at: ['clinic'], when: 'yes' },
];
export const ENDINGS: Ending[] = [{ id: 'end', title: 'End', when: 'yes', cards: ['one', { if: 'kills>0', text: 'two' }] }];
