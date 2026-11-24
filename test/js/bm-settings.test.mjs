import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { beforeEach, describe, expect, it } from "vitest";

// Business Manager pages IRIOS Media → Sponsored Products and Display: adding and removing table rows. The markup is the
// table structure of templates/default/irios/settings/tables.isml (one stored row and the hidden template row).

const script = readFileSync(resolve(__dirname, "../../cartridges/bm_irios/cartridge/static/default/js/irios-settings.js"), "utf8");

function page() {
  document.body.innerHTML = `
    <form id="irios-settings-form">
      <table data-irios-table="sponsored">
        <tbody>
          <tr>
            <td><input name="sponsoredPosition" value="1"></td>
            <td><input name="sponsoredId" value="12"></td>
            <td><input name="sponsoredAuth" value="a"></td>
            <td><button type="button" class="irios-remove">Remove</button></td>
          </tr>
        </tbody>
        <tfoot>
          <tr data-irios-template hidden>
            <td><input name="sponsoredPosition" disabled></td>
            <td><input name="sponsoredId" disabled></td>
            <td><input name="sponsoredAuth" disabled></td>
            <td><button type="button" class="irios-remove">Remove</button></td>
          </tr>
        </tfoot>
      </table>
      <button type="button" data-irios-add="sponsored">Add position</button>
      <table data-irios-table="display">
        <tbody></tbody>
        <tfoot>
          <tr data-irios-template hidden>
            <td><input name="displayTag" disabled></td>
            <td><select name="displayDevice" disabled><option value="all">All</option><option value="desktop">Desktop</option><option value="mobile">Mobile</option></select></td>
            <td><select name="displayPosition" disabled>
              <option value="" data-ad-unit="">Manual only</option>
              <option value="product_before_description" data-ad-unit="pdp-main">Product: description (pdp-main)</option>
              <option value="category_before_products" data-ad-unit="plp-top">Category: top (plp-top)</option>
            </select></td>
            <td><button type="button" class="irios-remove">Remove</button></td>
          </tr>
        </tfoot>
      </table>
      <button type="button" data-irios-add="display">Add placement</button>
    </form>`;
  new Function(script)();
  return document.getElementById("irios-settings-form");
}

const submitted = (form, name) => new FormData(form).getAll(name);

describe("bm_irios settings tables", () => {
  let form;
  beforeEach(() => {
    form = page();
  });

  it("the hidden template row is never submitted", () => {
    expect(submitted(form, "sponsoredPosition")).toEqual(["1"]);
    expect(submitted(form, "displayTag")).toEqual([]);
  });

  it("adds an enabled, visible copy of the template row at the end of its table, and focuses it", () => {
    form.querySelector('[data-irios-add="sponsored"]').click();
    const rows = form.querySelectorAll('[data-irios-table="sponsored"] tbody tr');
    expect(rows).toHaveLength(2);
    expect(rows[1].hidden).toBe(false);
    expect(rows[1].hasAttribute("data-irios-template")).toBe(false);
    expect(document.activeElement).toBe(rows[1].querySelector("input"));
    rows[1].querySelector('[name="sponsoredPosition"]').value = "2";
    expect(submitted(form, "sponsoredPosition")).toEqual(["1", "2"]);

    form.querySelector('[data-irios-add="display"]').click();
    expect(form.querySelectorAll('[data-irios-table="display"] tbody tr')).toHaveLength(1);
    expect(submitted(form, "displayPosition")).toEqual([""]);
  });

  it("removes a row, but never the template", () => {
    form.querySelector('[data-irios-table="sponsored"] tbody .irios-remove').click();
    expect(form.querySelectorAll('[data-irios-table="sponsored"] tbody tr')).toHaveLength(0);
    form.querySelector("tr[data-irios-template] .irios-remove").click();
    expect(form.querySelectorAll("tr[data-irios-template]")).toHaveLength(2);
    // And it still adds rows afterwards
    form.querySelector('[data-irios-add="sponsored"]').click();
    expect(form.querySelectorAll('[data-irios-table="sponsored"] tbody tr')).toHaveLength(1);
  });

  const newPlacement = () => {
    form.querySelector('[data-irios-add="display"]').click();
    const rows = form.querySelectorAll('[data-irios-table="display"] tbody tr');
    return rows[rows.length - 1];
  };
  const choose = (row, name, value) => {
    const select = row.querySelector(`[name="${name}"]`);
    select.value = value;
    select.dispatchEvent(new Event("change", { bubbles: true }));
  };
  const tagOf = (row) => row.querySelector('[name="displayTag"]').value;

  it("with the Tag empty, choosing a position fills it with the name of its ad unit, -mobile for a mobile row", () => {
    const row = newPlacement();
    choose(row, "displayPosition", "product_before_description");
    expect(tagOf(row)).toBe("pdp-main");

    // The tag the page filled follows the position and the device until it is edited
    choose(row, "displayPosition", "category_before_products");
    expect(tagOf(row)).toBe("plp-top");
    choose(row, "displayDevice", "mobile");
    expect(tagOf(row)).toBe("plp-top-mobile");

    const mobile = newPlacement();
    choose(mobile, "displayDevice", "mobile");
    expect(tagOf(mobile)).toBe("");
    choose(mobile, "displayPosition", "product_before_description");
    expect(tagOf(mobile)).toBe("pdp-main-mobile");
    expect(submitted(form, "displayTag")).toEqual(["plp-top-mobile", "pdp-main-mobile"]);
  });

  it("a tag typed by hand is never changed", () => {
    const row = newPlacement();
    row.querySelector('[name="displayTag"]').value = "summer-banner";
    choose(row, "displayPosition", "product_before_description");
    expect(tagOf(row)).toBe("summer-banner");

    const edited = newPlacement();
    choose(edited, "displayPosition", "product_before_description");
    edited.querySelector('[name="displayTag"]').value = "pdp-hero";
    choose(edited, "displayPosition", "category_before_products");
    expect(tagOf(edited)).toBe("pdp-hero");
  });

  it("Manual only suggests nothing", () => {
    const row = newPlacement();
    choose(row, "displayPosition", "");
    expect(tagOf(row)).toBe("");
  });

  it("a click elsewhere does nothing", () => {
    form.querySelector("table").click();
    expect(form.querySelectorAll('[data-irios-table="sponsored"] tbody tr')).toHaveLength(1);
  });
});
