/** The product's own confirmation (alertdialog); never the browser's. */
import { esc } from '../lib/dom';
import { dialog } from '../lib/overlay';

export function confirmRemoval(title: string, text: string, label: string, run: () => Promise<unknown>, danger = true) {
  dialog({ title, body: `<p>${esc(text)}</p>`, confirm: label, danger, submit: async () => void (await run()) });
}
