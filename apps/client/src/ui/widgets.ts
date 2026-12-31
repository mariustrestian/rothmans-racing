import { h } from "./dom";

export function pageTitle(title: string, subtitle: string, ...actions: HTMLElement[]): HTMLElement {
  return h("div", { class: "page-title" },
    h("div", {}, h("h1", {}, title), h("p", {}, subtitle)),
    actions.length > 0 && h("div", { class: "actions" }, ...actions));
}

export function panel(title: string, ...children: Array<Node | false>): HTMLElement {
  return h("section", { class: "panel" }, title && h("h2", {}, title), ...children);
}

export function stat(label: string, value: string, unit = "", note = ""): HTMLElement {
  return h("div", { class: "stat" },
    h("dt", {}, label),
    h("dd", {}, value, unit && h("small", {}, ` ${unit}`)),
    note && h("dd", { class: "note" }, note));
}

export function button(label: string, onClick: () => void, variant: "primary" | "ghost" | "plain" = "plain",
  props: Record<string, unknown> = {}): HTMLButtonElement {
  return h("button", { class: `btn ${variant}`, type: "button", onclick: onClick, ...props }, label);
}

export function segmented<T>(label: string, options: Array<{ value: T; label: string }>, selected: T,
  onSelect: (value: T) => void): HTMLElement {
  return h("div", { class: "field" },
    h("span", { class: "field-label" }, label),
    h("div", { class: "segmented", role: "group", "aria-label": label },
      options.map((option) => h("button", {
        type: "button",
        "aria-pressed": String(option.value === selected),
        "data-focus": `${label}:${option.label}`,
        onclick: () => onSelect(option.value),
      }, option.label))));
}

/**
 * Range input with a live value label. `onInput` fires while dragging and must not
 * rebuild the slider itself, otherwise the drag would be interrupted.
 */
export function slider(options: {
  id: string;
  label: string;
  min: number;
  max: number;
  step: number;
  value: number;
  format: (value: number) => string;
  hint?: string;
  onInput: (value: number) => void;
}): HTMLElement {
  const output = h("output", { for: options.id }, options.format(options.value));
  const input = h("input", {
    id: options.id, type: "range", min: options.min, max: options.max, step: options.step,
    "data-focus": options.id,
  });
  input.value = String(options.value);
  input.disabled = options.max <= options.min;
  input.addEventListener("input", () => {
    const value = Number(input.value);
    output.textContent = options.format(value);
    options.onInput(value);
  });
  return h("div", { class: "field" },
    h("div", { class: "field-head" }, h("label", { for: options.id }, options.label), output),
    input,
    options.hint && h("p", { class: "hint" }, options.hint));
}
