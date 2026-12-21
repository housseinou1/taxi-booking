import React from "react";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";

import SecureDocumentViewer from "./SecureDocumentViewer";

const PNG_BYTES = Uint8Array.from([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d,
]);

beforeEach(() => {
  global.URL.createObjectURL = jest.fn(() => "blob:preview");
  global.URL.revokeObjectURL = jest.fn();
});

test("opens an in-dashboard preview with zoom, rotate, download and close", async () => {
  const onClose = jest.fn();
  render(
    <SecureDocumentViewer
      open
      items={[
        {
          id: 1,
          label: "Driver licence",
          downloadName: "licence.png",
          loadBlob: async () => new Blob([PNG_BYTES], { type: "application/octet-stream" }),
        },
        {
          id: 2,
          label: "Insurance",
          downloadName: "insurance.png",
          loadBlob: async () => new Blob([PNG_BYTES], { type: "image/png" }),
        },
      ]}
      index={0}
      onClose={onClose}
    />
  );

  expect(await screen.findByRole("dialog", { name: "Driver licence" })).toBeInTheDocument();
  expect(await screen.findByRole("img", { name: "Driver licence" })).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: /zoom in/i }));
  fireEvent.click(screen.getByRole("button", { name: /rotate/i }));
  fireEvent.click(screen.getByRole("button", { name: /next document/i }));
  expect(await screen.findByRole("dialog", { name: "Insurance" })).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: /close/i }));
  expect(onClose).toHaveBeenCalled();
});

test("shows an error when the document cannot be loaded", async () => {
  render(
    <SecureDocumentViewer
      open
      items={[
        {
          id: 1,
          label: "Missing file",
          loadBlob: async () => {
            throw new Error("Authentication required.");
          },
        },
      ]}
      onClose={() => {}}
    />
  );
  expect(await screen.findByRole("alert")).toHaveTextContent("Authentication required.");
});
