import { useId, useState } from "react";
import { normalize } from "./priceFinderData";

export default function PriceSearch({ label, placeholder, options, value, onChange, disabled }) {
  const id = useId();
  const selected = options.find((option) => option.id === value);
  const [query, setQuery] = useState("");
  const [editing, setEditing] = useState(false);
  const [active, setActive] = useState(-1);
  const search = editing ? normalize(query) : "";
  const prefix = [];
  const other = [];
  for (const option of options) {
    if (!search || normalize(option.label).startsWith(search)) prefix.push(option);
    else if (normalize(option.label + " " + (option.search ?? "")).includes(search)) other.push(option);
    if (prefix.length === 12) break;
  }
  const matches = [...prefix, ...other.slice(0, 12 - prefix.length)];
  const open = editing && !disabled;

  function select(option) {
    onChange(option.id);
    setEditing(false);
    setActive(-1);
  }

  return (
    <div className="pf-field pf-search">
      <label htmlFor={id}>{label}</label>
      <input id={id} type="text" role="combobox" aria-autocomplete="list" autoComplete="off"
        aria-expanded={open} aria-controls={open ? id + "-list" : undefined}
        aria-activedescendant={open && matches[active] ? id + "-" + active : undefined}
        placeholder={placeholder} disabled={disabled} value={editing ? query : selected?.label ?? ""}
        onFocus={(event) => { setQuery(selected?.label ?? ""); setEditing(true); setActive(-1); event.target.select(); }}
        onBlur={() => { setEditing(false); setActive(-1); }}
        onChange={(event) => { setQuery(event.target.value); setEditing(true); setActive(-1); onChange(""); }}
        onKeyDown={(event) => {
          if (event.key === "Escape") { setEditing(false); setActive(-1); }
          if (event.key === "ArrowDown" || event.key === "ArrowUp") {
            event.preventDefault();
            setEditing(true);
            const offset = event.key === "ArrowDown" ? 1 : -1;
            setActive((index) => Math.max(0, Math.min(matches.length - 1, index + offset)));
          }
          if (event.key === "Enter" && open && matches.length) { event.preventDefault(); select(matches[Math.max(0, active)]); }
        }} />
      {open && (
        <div className="pf-search-menu">
          <div id={id + "-list"} role="listbox" aria-label={label}>
            {matches.map((option, index) => <div key={option.id} id={id + "-" + index} role="option"
              aria-selected={index === active} onMouseDown={(event) => event.preventDefault()}
              onClick={() => select(option)}>{option.label}</div>)}
          </div>
          {!matches.length && <p role="status">No matches found.</p>}
        </div>
      )}
    </div>
  );
}
