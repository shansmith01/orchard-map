import assert from "node:assert/strict";
import { test } from "node:test";
import { renderToStaticMarkup } from "react-dom/server";
import type { Layout, Vine } from "./layout";
import PrintBlock from "../pages/blocks/[id]/print";

function render(layout: Layout) {
  return renderToStaticMarkup(
    <PrintBlock
      orchardName="Test orchard"
      block={{ id: 1, orchardId: 1, name: "Test block", updatedAt: "2026-12-01", layout }}
    />,
  );
}

test("printed notes identify vines by row, bay and physical order, and continue onto numbered sheets", () => {
  const vines: Vine[] = Array.from({ length: 9 }, (_, i) => ({
    id: `v${i}`,
    sex: "female",
    status: "unknown",
    y: (i + 1) / 10,
    note: `Note ${i + 1}`,
  }));
  const html = render({
    rowSpacingM: 4,
    rows: [
      { id: "r1", name: "Custom row", offsetM: 0, bays: [] },
      {
        id: "r2",
        name: "",
        offsetM: 0,
        bays: [
          { id: "b1", lengthM: 6, vines: [] },
          {
            id: "b2",
            lengthM: 6,
            vines: [...vines]
              .reverse()
              .concat({ id: "blank", sex: "male", status: "ok", y: 0, note: "  " }),
          },
        ],
      },
    ],
  });
  for (let i = 1; i <= 9; i++) {
    assert.equal(
      html.split(`<td>Row 2</td><td>2</td><td>${i + 1}</td><td>Note ${i}</td>`).length - 1,
      1,
    );
  }
  assert.match(html, /Sheet 3 of 3/);
  assert.equal(html.split('aria-label="Vine notes ').length - 1, 2);
  // Nine noted vines plus the badge shown in the map legend; blank notes have no badge.
  assert.equal(html.split('aria-label="Has note"').length - 1, 10);
});

test("a block without notes has no notes sheets", () => {
  const html = render({
    rowSpacingM: 4,
    rows: [
      {
        id: "r",
        name: "Row 1",
        offsetM: 0,
        bays: [
          {
            id: "b",
            lengthM: 6,
            vines: [{ id: "v", sex: "female", status: "ok", y: 0.5, note: "" }],
          },
        ],
      },
    ],
  });
  assert.doesNotMatch(html, /class="sheet notes-sheet"/);
  assert.match(html, /Sheet 1 of 1/);
});
