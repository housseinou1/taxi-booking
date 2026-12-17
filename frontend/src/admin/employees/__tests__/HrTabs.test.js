import React, { useState } from "react";
import { fireEvent, render, screen, within } from "@testing-library/react";

import { HrTabs } from "../HrWidgets";

const ENTRIES = [
  { id: "one", label: "One" },
  {
    key: "more",
    label: "More",
    items: [
      { id: "two", label: "Two" },
      { id: "three", label: "Three" },
    ],
  },
];

function Harness({ onChange = () => {} }) {
  const [active, setActive] = useState("one");
  return (
    <HrTabs
      label="Sections"
      entries={ENTRIES}
      active={active}
      onChange={(id) => {
        setActive(id);
        onChange(id);
      }}
    />
  );
}

describe("HrTabs", () => {
  test("marks the active tab and switches on click", () => {
    const onChange = jest.fn();
    render(<Harness onChange={onChange} />);
    expect(screen.getByRole("button", { name: "One" })).toHaveAttribute("aria-current", "page");
    fireEvent.click(screen.getByRole("button", { name: /More/ }));
    fireEvent.click(within(screen.getByRole("list")).getByRole("button", { name: "Three" }));
    expect(onChange).toHaveBeenCalledWith("three");
    expect(screen.queryByRole("list")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: /More: Three/ })).toBeInTheDocument();
  });

  test("a dropdown menu closes with Escape and when clicking elsewhere", () => {
    render(<Harness />);
    fireEvent.click(screen.getByRole("button", { name: /More/ }));
    expect(screen.getByRole("list")).toBeInTheDocument();
    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByRole("list")).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /More/ }));
    fireEvent.mouseDown(document.body);
    expect(screen.queryByRole("list")).not.toBeInTheDocument();
  });

  test("the narrow-screen list groups the menu items", () => {
    render(<Harness />);
    const select = screen.getByRole("combobox", { name: "Sections" });
    fireEvent.change(select, { target: { value: "two" } });
    expect(select).toHaveValue("two");
    expect(select.querySelectorAll("optgroup")).toHaveLength(1);
  });
});
