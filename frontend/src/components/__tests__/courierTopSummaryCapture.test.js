// Dumps the real CourierTopSummary markup for the driver-parity review shots.
import React from "react";
import { render } from "@testing-library/react";
import fs from "fs";
import path from "path";
import CourierTopSummary from "../../delivery/components/CourierTopSummary";

const OUT = path.join(__dirname, "../../../../release/driver-earnings-top");

function dump(name, container) {
  fs.mkdirSync(OUT, { recursive: true });
  fs.writeFileSync(path.join(OUT, name), container.innerHTML, "utf8");
}

describe("courier top summary capture", () => {
  it("captures the online delivery earnings strip", () => {
    const { container } = render(
      <CourierTopSummary
        todayEarnings={{ amount: "1,240", count: 8 }}
        rating="4.9"
        acceptanceRate={92}
        statusOnline
      />
    );
    expect(container.innerHTML).toContain("cce-top-summary");
    dump("delivery-strip.html", container);
  });
});
