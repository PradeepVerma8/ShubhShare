(() => {
  "use strict";
  const form = document.getElementById("newEventForm");
  if (!form) return;

  function validateRows() {
    const names = new Set();
    for (const input of form.querySelectorAll('[name="album_name"]')) {
      const name = input.value.trim().toLowerCase();
      input.setCustomValidity(name && names.has(name) ? "Choose a different album name." : "");
      if (name) names.add(name);
    }
    for (const row of form.querySelectorAll(".qe-detail-row")) {
      const [label, value] = row.querySelectorAll("input");
      label.setCustomValidity(value.value.trim() && !label.value.trim() ? "Enter a label." : "");
      value.setCustomValidity(label.value.trim() && !value.value.trim() ? "Enter a value." : "");
    }
  }
  form.addEventListener("input", validateRows);
  form.addEventListener("submit", (event) => {
    validateRows();
    if (!form.reportValidity()) event.preventDefault();
  });

  for (const section of form.querySelectorAll("[data-builder]")) {
    const rows = section.querySelector("[data-rows]");
    const add = section.querySelector("[data-add]");
    const prototype = rows.firstElementChild.cloneNode(true);
    function appendRow() {
      const row = prototype.cloneNode(true);
      for (const input of row.querySelectorAll("input")) input.value = "";
      rows.append(row);
      row.querySelector("input").focus();
    }
    add.addEventListener("click", appendRow);
    rows.addEventListener("click", (event) => {
      const remove = event.target.closest("[data-remove]");
      if (!remove) return;
      const row = remove.closest(".qe-builder-row");
      const next = row.nextElementSibling || row.previousElementSibling;
      row.remove();
      validateRows();
      (next?.querySelector("input") || add).focus();
    });
    rows.addEventListener("keydown", (event) => {
      if (event.key !== "Enter" || event.isComposing || !event.target.matches("input")) return;
      event.preventDefault();
      const row = event.target.closest(".qe-builder-row");
      const next = event.target.nextElementSibling;
      if (next.matches("input")) next.focus();
      else if (row.nextElementSibling) row.nextElementSibling.querySelector("input").focus();
      else if (event.target.value.trim()) appendRow();
    });
  }
})();
