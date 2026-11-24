import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { beforeEach, describe, expect, it } from "vitest";

// Business Manager page IRIOS Media → General → Privacy: the sensitive categories tree. The markup is what
// templates/default/irios/settings/fields.isml renders for this site catalog, with Health marked:
//   Health (marked) > Allergy > Pollen; Health > Diabetes; Beauty (offline) > Skin; Toys
// and "old", a marked ID the catalog no longer has.

const script = readFileSync(resolve(__dirname, "../../cartridges/bm_irios/cartridge/static/default/js/irios-settings.js"), "utf8");

function node({ id, name, path, index, own = false, included = false, offline = false, children = null, expanded = false }) {
  const checked = own || included;
  const twist = children
    ? `<button type="button" class="irios-tree-twist" data-irios-twist aria-expanded="${expanded}" aria-controls="k-children-${index}" aria-label="Subcategories of ${name}"></button>`
    : `<span class="irios-tree-spacer"></span>`;
  return `<li class="irios-tree-node" data-irios-node data-id="${id}" data-name="${name}">
      <div class="irios-tree-row">${twist}
        <label><input type="checkbox" name="k" value="${id}" data-path="${path}" data-own="${own}" ${checked ? "checked" : ""} ${included ? "disabled" : ""}>
          <span class="irios-tree-name">${name}</span> <code>${id}</code>
          ${offline ? '<span class="irios-tree-tag">offline</span>' : ""}
          <span class="irios-tree-tag irios-tree-included" data-irios-included ${included ? "" : "hidden"}>included</span></label>
      </div>
      ${children ? `<ul id="k-children-${index}" ${expanded ? "" : "hidden"}>${children.join("")}</ul>` : ""}
    </li>`;
}

function page() {
  document.body.innerHTML = `
    <form id="irios-settings-form">
      <span id="k-label">Sensitive categories</span>
      <div class="irios-tree" data-irios-tree>
        <div class="irios-tree-bar">
          <span data-irios-tree-summary>1 category marked: Health</span>
          <button type="button" data-irios-tree-toggle aria-expanded="false" aria-controls="k-panel">Show categories</button>
        </div>
        <div class="irios-notice">
          <ul><li><label><input type="checkbox" name="k" value="old" data-path="old" checked> <code>old</code></label></li></ul>
        </div>
        <div id="k-panel" data-irios-tree-panel hidden>
          <label><span>Filter</span><input type="search" data-irios-tree-filter></label>
          <p data-irios-tree-nomatch hidden>No category matches.</p>
          <ul class="irios-tree-list" aria-labelledby="k-label">
            ${node({ id: "health", name: "Health", path: "Health", index: 0, own: true, children: [
              node({ id: "allergy", name: "Allergy", path: "Health > Allergy", index: 1, included: true, children: [
                node({ id: "pollen", name: "Pollen", path: "Health > Allergy > Pollen", index: 2, included: true }),
              ] }),
              node({ id: "diabetes", name: "Diabetes", path: "Health > Diabetes", index: 3, included: true }),
            ] })}
            ${node({ id: "beauty", name: "Beauty", path: "Beauty", index: 4, offline: true, children: [
              node({ id: "skin", name: "Skin", path: "Beauty > Skin", index: 5 }),
            ] })}
            ${node({ id: "toys", name: "Toys", path: "Toys", index: 6 })}
          </ul>
        </div>
      </div>
      <button type="submit">Save</button>
    </form>`;
  new Function(script)();
  return document.getElementById("irios-settings-form");
}

const $ = (selector) => document.querySelector(selector);
const item = (id) => $(`[data-irios-node][data-id="${id}"]`);
const box = (id) => item(id).querySelector("input");
const twist = (id) => item(id).querySelector("[data-irios-twist]");
const included = (id) => !item(id).querySelector("[data-irios-included]").hidden;
const submitted = (form) => new FormData(form).getAll("k");
const summary = () => $("[data-irios-tree-summary]").textContent;
const visible = () => [...document.querySelectorAll("[data-irios-node]")]
  .filter((li) => !li.hidden && !li.closest("ul[hidden]"))
  .map((li) => li.getAttribute("data-id"));

function click(input) {
  input.click();
}

function filter(text) {
  const input = $("[data-irios-tree-filter]");
  input.value = text;
  input.dispatchEvent(new Event("input", { bubbles: true }));
}

describe("bm_irios sensitive categories tree", () => {
  let form;
  beforeEach(() => {
    form = page();
  });

  it("starts folded to its summary, and the toggle shows and hides the categories", () => {
    const toggle = $("[data-irios-tree-toggle]");
    expect($("[data-irios-tree-panel]").hidden).toBe(true);
    expect(summary()).toBe("1 category marked: Health");
    toggle.click();
    expect($("[data-irios-tree-panel]").hidden).toBe(false);
    expect(toggle.getAttribute("aria-expanded")).toBe("true");
    expect(toggle.textContent).toBe("Hide categories");
    toggle.click();
    expect($("[data-irios-tree-panel]").hidden).toBe(true);
    expect(toggle.getAttribute("aria-expanded")).toBe("false");
    expect(toggle.textContent).toBe("Show categories");
  });

  it("each branch opens and closes on its own", () => {
    expect(visible()).toEqual(["health", "beauty", "toys"]);
    twist("beauty").click();
    expect(twist("beauty").getAttribute("aria-expanded")).toBe("true");
    expect(visible()).toEqual(["health", "beauty", "skin", "toys"]);
    twist("health").click();
    expect(visible()).toEqual(["health", "allergy", "diabetes", "beauty", "skin", "toys"]);
    twist("beauty").click();
    expect(twist("beauty").getAttribute("aria-expanded")).toBe("false");
    expect(visible()).toEqual(["health", "allergy", "diabetes", "beauty", "toys"]);
  });

  it("submits only the categories marked by hand, not the included ones", () => {
    expect(submitted(form)).toEqual(["old", "health"]);
    expect(included("allergy")).toBe(true);
    expect(box("pollen").checked && box("pollen").disabled).toBe(true);
  });

  it("checking a category includes its whole branch; unchecking gives each one back its own mark", () => {
    click(box("beauty"));
    expect(box("skin").checked && box("skin").disabled).toBe(true);
    expect(included("skin")).toBe(true);
    expect(submitted(form)).toEqual(["old", "health", "beauty"]);
    expect(summary()).toBe("3 categories marked: old, Health, Beauty");

    click(box("beauty"));
    expect(box("skin").checked || box("skin").disabled).toBe(false);
    expect(included("skin")).toBe(false);

    click(box("skin"));
    click(box("beauty"));
    expect(submitted(form)).toEqual(["old", "health", "beauty"]);
    click(box("beauty"));
    expect(box("skin").checked, "its own mark comes back").toBe(true);
    expect(box("skin").disabled).toBe(false);
    expect(submitted(form)).toEqual(["old", "health", "skin"]);
  });

  it("unchecking everything submits nothing, and the summary says so", () => {
    click(form.querySelector('input[value="old"]'));
    click(box("health"));
    expect(["allergy", "pollen", "diabetes"].map((id) => box(id).checked)).toEqual([false, false, false]);
    expect(submitted(form)).toEqual([]);
    expect(summary()).toBe("No sensitive categories");
  });

  it("names three marked categories at most in the summary", () => {
    click(box("toys"));
    click(box("skin"));
    expect(summary()).toBe("4 categories marked: old, Health, Beauty > Skin…");
  });

  it("the filter opens the branches with matches and hides the rest; clearing it brings back the tree as it was", () => {
    $("[data-irios-tree-toggle]").click();
    twist("beauty").click();
    filter("poll");
    expect(visible()).toEqual(["health", "allergy", "pollen"]);
    expect(twist("health").getAttribute("aria-expanded")).toBe("true");

    filter("SKIN");
    expect(visible()).toEqual(["beauty", "skin"]);

    filter("allergy");
    expect(visible(), "a match shows closed, with its branch to open").toEqual(["health", "allergy"]);
    twist("allergy").click();
    expect(visible()).toEqual(["health", "allergy", "pollen"]);

    filter("toys");
    expect(visible()).toEqual(["toys"]);
    expect($("[data-irios-tree-nomatch]").hidden).toBe(true);

    filter("nothing like this");
    expect(visible()).toEqual([]);
    expect($("[data-irios-tree-nomatch]").hidden).toBe(false);

    filter("");
    expect(visible()).toEqual(["health", "beauty", "skin", "toys"]);
    expect($("[data-irios-tree-nomatch]").hidden).toBe(true);
  });

  it("Enter in the filter does not submit the settings", () => {
    const event = new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true });
    $("[data-irios-tree-filter]").dispatchEvent(event);
    expect(event.defaultPrevented).toBe(true);
  });

  it("removing a category the catalog no longer has is unchecking it", () => {
    click(form.querySelector('input[value="old"]'));
    expect(submitted(form)).toEqual(["health"]);
    expect(summary()).toBe("1 category marked: Health");
  });
});
