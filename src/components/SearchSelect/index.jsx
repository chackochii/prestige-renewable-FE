// A select you can type into: the field shows the chosen option, typing
// filters the list beneath it, and a click, or ↑ ↓ then Enter, picks one.
// The list is drawn on the page body, positioned from the field, so a scrolling
// parent (a table wrapper, a modal) cannot clip it; it opens upward when there is
// no room beneath.
// `options` are [{ value, label }]; `onChange(value)` gets the chosen value.

import { useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";

export default function SearchSelect({ id, value, options = [], onChange, placeholder = "Type to search…", disabled = false, emptyText = "No matches", autoFocus = false, onSearch = null }) {
  const listId = useId();
  const selected = options.find((option) => option.value === value) ?? null;
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const [box, setBox] = useState(null); // where the floating list goes
  const inputRef = useRef(null);

  const term = query.trim().toLowerCase();
  // With onSearch the parent filters on the server, so every option shown already matches.
  const matches = term && !onSearch ? options.filter((option) => option.label.toLowerCase().includes(term)) : options;

  const place = () => {
    const el = inputRef.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    const below = window.innerHeight - r.bottom - 12;
    const above = r.top - 12;
    const up = below < 180 && above > below;
    const maxHeight = Math.max(120, Math.min(240, up ? above : below));
    setBox({ left: r.left, width: r.width, maxHeight, ...(up ? { bottom: window.innerHeight - r.top + 4 } : { top: r.bottom + 4 }) });
  };

  useLayoutEffect(() => {
    if (open) place();
  }, [open, matches.length]);

  useEffect(() => {
    if (!open) return undefined;
    window.addEventListener("resize", place);
    window.addEventListener("scroll", place, true); // the modal or table scrolling
    return () => {
      window.removeEventListener("resize", place);
      window.removeEventListener("scroll", place, true);
    };
  }, [open]);

  const choose = (option) => {
    onChange(option.value);
    setQuery("");
    setOpen(false);
  };

  const onKeyDown = (e) => {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      if (!open) setOpen(true);
      setActive((i) => {
        const next = i + (e.key === "ArrowDown" ? 1 : -1);
        return Math.max(0, Math.min(matches.length - 1, next));
      });
    } else if (e.key === "Enter" && open) {
      e.preventDefault();
      if (matches[active]) choose(matches[active]);
    } else if (e.key === "Escape" && open) {
      e.stopPropagation();
      setOpen(false);
      setQuery("");
    }
  };

  return (
    <div className="search-select">
      <input
        id={id}
        ref={inputRef}
        type="text"
        role="combobox"
        aria-expanded={open}
        aria-controls={listId}
        aria-autocomplete="list"
        autoComplete="off"
        autoFocus={autoFocus}
        disabled={disabled}
        placeholder={selected ? selected.label : placeholder}
        value={open ? query : (selected?.label ?? "")}
        onFocus={() => {
          setOpen(true);
          setActive(0);
        }}
        onChange={(e) => {
          setQuery(e.target.value);
          onSearch?.(e.target.value.trim());
          setActive(0);
          setOpen(true);
        }}
        onBlur={() => {
          setOpen(false);
          setQuery("");
        }}
        onKeyDown={onKeyDown}
      />
      {open && !disabled && box
        ? createPortal(
        <ul className="search-select-list is-floating" id={listId} role="listbox" style={box}>
          {matches.length ? (
            matches.map((option, index) => (
              <li
                key={option.value}
                role="option"
                aria-selected={option.value === value}
                className={`${index === active ? "is-active" : ""}${option.value === value ? " is-selected" : ""}`.trim() || undefined}
                // mousedown, not click: it lands before the input's blur closes the list.
                onMouseDown={(e) => {
                  e.preventDefault();
                  choose(option);
                }}
                onMouseEnter={() => setActive(index)}
              >
                {option.label}
              </li>
            ))
          ) : (
            <li className="search-select-empty">{emptyText}</li>
          )}
        </ul>,
        document.body,
      )
        : null}
    </div>
  );
}
