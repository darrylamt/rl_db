"use client";

import type { ReactNode } from "react";

/**
 * A submit button that asks first. `{ticked}` and `{unticked}` in the message
 * are replaced with how many of the form's `countName` checkboxes are ticked
 * and not ticked when it is pressed, so the question states what will happen.
 */
export function ConfirmSubmit({
  message,
  countName,
  name,
  value,
  className,
  children,
}: {
  message: string;
  countName?: string;
  name?: string;
  value?: string;
  className?: string;
  children: ReactNode;
}) {
  return (
    <button
      type="submit"
      name={name}
      value={value}
      className={className}
      onClick={(e) => {
        let text = message;
        const form = e.currentTarget.form;
        if (form && countName) {
          const boxes = Array.from(
            form.querySelectorAll<HTMLInputElement>(`input[type=checkbox][name="${countName}"]`)
          );
          const ticked = boxes.filter((b) => b.checked).length;
          text = text
            .replace("{ticked}", String(ticked))
            .replace("{unticked}", String(boxes.length - ticked));
        }
        if (!window.confirm(text)) e.preventDefault();
      }}
    >
      {children}
    </button>
  );
}
