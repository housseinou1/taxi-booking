import React, { useMemo, useState } from "react";

export default function SearchableSelect({
  label,
  value,
  onChange,
  options,
  placeholder = "Search",
  getValue = (item) => item.value,
  getLabel = (item) => item.label,
}) {
  const [query, setQuery] = useState("");
  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase();
    const matched = !needle
      ? options
      : options.filter((item) => String(getLabel(item) || "").toLowerCase().includes(needle));
    if (value && !matched.some((item) => String(getValue(item)) === String(value))) {
      const selected = options.find((item) => String(getValue(item)) === String(value));
      return selected ? [selected, ...matched] : matched;
    }
    return matched;
  }, [getLabel, getValue, options, query, value]);

  return (
    <label>
      {label}
      <input
        value={query}
        onChange={(event) => setQuery(event.target.value)}
        placeholder={placeholder}
        aria-label={`${label} search`}
      />
      <select value={value} onChange={(event) => onChange(event.target.value)}>
        {filtered.map((item) => (
          <option key={getValue(item)} value={getValue(item)}>
            {getLabel(item)}
          </option>
        ))}
      </select>
    </label>
  );
}
