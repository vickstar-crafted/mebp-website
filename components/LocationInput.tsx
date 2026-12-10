"use client";

import { useEffect, useId, useRef, useState } from "react";

type Suggestion = { id: string; text: string };

type LocationInputProps = {
  id?: string;
  name?: string;
  /** Pass `value` to control the field, or `defaultValue` to leave it uncontrolled. */
  value?: string;
  defaultValue?: string;
  onValueChange?: (value: string) => void;
  placeholder?: string;
  maxLength?: number;
  required?: boolean;
  /** Use a multi-line box (for full delivery addresses). */
  multiline?: boolean;
  rows?: number;
  className?: string;
};

const baseFieldClass =
  "w-full rounded-xl border border-gray-300 bg-white px-4 py-3 text-base text-gray-900 placeholder:text-gray-400 outline-none transition focus:border-green-600 focus:ring-2 focus:ring-green-600/20";

const MIN_QUERY_LENGTH = 3;
const DEBOUNCE_MS = 300;

function newSessionToken() {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) {
    return crypto.randomUUID();
  }

  return `${Date.now().toString(36)}${Math.random().toString(36).slice(2)}0000000000`;
}

/**
 * A location field with Google Maps address suggestions. Picking a suggestion
 * fills in a verified address; typing your own address always works too.
 * If suggestions are unavailable the field is just a normal text box.
 */
export default function LocationInput({
  id,
  name,
  value,
  defaultValue = "",
  onValueChange,
  placeholder,
  maxLength,
  required,
  multiline = false,
  rows = 3,
  className = "",
}: LocationInputProps) {
  const generatedId = useId();
  const fieldId = id ?? generatedId;
  const listId = `${fieldId}-suggestions`;

  const [internal, setInternal] = useState(defaultValue);
  const text = value ?? internal;

  const [suggestions, setSuggestions] = useState<Suggestion[]>([]);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const [verified, setVerified] = useState(false);

  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const controller = useRef<AbortController | null>(null);
  const session = useRef("");
  const disabled = useRef(false);

  useEffect(() => {
    return () => {
      if (timer.current) clearTimeout(timer.current);
      controller.current?.abort();
    };
  }, []);

  function update(next: string) {
    setInternal(next);
    onValueChange?.(next);
  }

  function close() {
    setOpen(false);
    setActive(-1);
  }

  async function lookup(query: string) {
    controller.current?.abort();
    const abort = new AbortController();
    controller.current = abort;

    if (!session.current) session.current = newSessionToken();

    try {
      const response = await fetch(
        `/api/places/autocomplete?q=${encodeURIComponent(query)}&session=${session.current}`,
        { signal: abort.signal }
      );

      if (!response.ok) {
        close();
        return;
      }

      const data = (await response.json()) as {
        suggestions?: Suggestion[];
        disabled?: boolean;
      };

      if (data.disabled) {
        disabled.current = true;
        close();
        return;
      }

      const list = data.suggestions ?? [];
      setSuggestions(list);
      setActive(-1);
      setOpen(list.length > 0);
    } catch {
      // Aborted or offline: the field keeps working as plain text.
    }
  }

  function handleChange(next: string) {
    update(next);
    setVerified(false);

    if (timer.current) clearTimeout(timer.current);

    const query = next.trim();

    if (disabled.current || query.length < MIN_QUERY_LENGTH) {
      controller.current?.abort();
      close();
      return;
    }

    timer.current = setTimeout(() => lookup(query), DEBOUNCE_MS);
  }

  function choose(suggestion: Suggestion) {
    if (timer.current) clearTimeout(timer.current);
    controller.current?.abort();

    update(suggestion.text);
    setVerified(true);
    close();

    // A new billing session starts after each completed selection.
    session.current = "";
  }

  function handleKeyDown(
    event: React.KeyboardEvent<HTMLInputElement | HTMLTextAreaElement>
  ) {
    if (!open) return;

    if (event.key === "ArrowDown") {
      event.preventDefault();
      setActive((current) => (current + 1) % suggestions.length);
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      setActive((current) =>
        current <= 0 ? suggestions.length - 1 : current - 1
      );
    } else if (event.key === "Enter" && active >= 0) {
      event.preventDefault();
      choose(suggestions[active]);
    } else if (event.key === "Escape") {
      close();
    }
  }

  const fieldProps = {
    id: fieldId,
    name,
    value: text,
    placeholder,
    maxLength,
    required,
    autoComplete: "off",
    role: "combobox" as const,
    "aria-expanded": open,
    "aria-controls": listId,
    "aria-autocomplete": "list" as const,
    "aria-activedescendant":
      active >= 0 ? `${fieldId}-option-${active}` : undefined,
    className: `${baseFieldClass} ${className}`,
    onKeyDown: handleKeyDown,
    onBlur: () => setTimeout(close, 150),
  };

  return (
    <div className="relative">
      {multiline ? (
        <textarea
          {...fieldProps}
          rows={rows}
          onChange={(event) => handleChange(event.target.value)}
        />
      ) : (
        <input
          {...fieldProps}
          type="text"
          onChange={(event) => handleChange(event.target.value)}
        />
      )}

      {open && (
        <ul
          id={listId}
          role="listbox"
          className="absolute z-30 mt-1 max-h-64 w-full overflow-y-auto rounded-xl border border-gray-200 bg-white py-1 shadow-lg"
        >
          {suggestions.map((suggestion, index) => (
            <li
              key={suggestion.id}
              id={`${fieldId}-option-${index}`}
              role="option"
              aria-selected={index === active}
              // mousedown (not click) so it fires before the field loses focus
              onMouseDown={(event) => {
                event.preventDefault();
                choose(suggestion);
              }}
              onMouseEnter={() => setActive(index)}
              className={`flex min-h-11 cursor-pointer items-center px-4 py-2 text-sm text-gray-900 ${
                index === active ? "bg-green-50" : ""
              }`}
            >
              {suggestion.text}
            </li>
          ))}

          <li
            aria-hidden="true"
            className="px-4 pb-1 pt-2 text-right text-[11px] text-gray-400"
          >
            Powered by Google
          </li>
        </ul>
      )}

      {verified && (
        <p className="mt-1 text-xs font-medium text-green-700">
          ✓ Address checked with Google Maps. You can still edit it.
        </p>
      )}
    </div>
  );
}
