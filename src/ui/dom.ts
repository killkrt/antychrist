import { icon } from './icons.ts';
import type { IconName } from './icons.ts';

/** A new element with its class and what goes inside; text is always taken literally. */
export function element<Tag extends keyof HTMLElementTagNameMap>(
  tag: Tag,
  className = '',
  ...inside: (Node | string)[]
): HTMLElementTagNameMap[Tag] {
  const made = document.createElement(tag);
  if (className) made.className = className;
  made.append(...inside);
  return made;
}

export function picture(name: IconName, size?: number): HTMLElement {
  const holder = element('span', 'picture');
  holder.innerHTML = icon(name, size);
  return holder;
}

export function button(className: string, onClick: () => void, ...inside: (Node | string)[]): HTMLButtonElement {
  const made = element('button', className, ...inside);
  made.type = 'button';
  made.addEventListener('click', onClick);
  return made;
}

export function setText(target: HTMLElement, text: string): void {
  if (target.textContent !== text) target.textContent = text;
}
