(() => {
  "use strict";
  for (const button of document.querySelectorAll("[data-copy-email]")) {
    button.hidden = false;
    button.addEventListener("click", async () => {
      const status = button.parentElement.querySelector('[role="status"]');
      try {
        await navigator.clipboard.writeText(button.dataset.copyEmail);
        status.textContent = "Email copied.";
      } catch {
        status.textContent = "Select the email address below and copy it manually.";
      }
    });
  }

  const help = document.getElementById("help-filter");
  if (help) {
    const input = help.querySelector("input");
    const status = help.querySelector("[role=status]");
    const sections = document.querySelectorAll("#help-tasks, #faq");
    function searchHelp() {
      const terms = input.value.trim().toLowerCase().split(/\s+/);
      let count = 0;
      for (const section of sections) {
        for (const item of section.querySelectorAll(".qs-question")) {
          const text = item.textContent.toLowerCase();
          item.hidden = !terms.every(term => text.includes(term));
          if (!item.hidden) count++;
        }
        section.hidden = !section.querySelector(".qs-question:not([hidden])");
      }
      status.textContent = !input.value.trim() ? "" : count ? count + (count === 1 ? " result" : " results") :
        "No matches. Try a shorter search or clear the search box.";
    }
    help.hidden = false;
    input.addEventListener("input", searchHelp);
    window.addEventListener("pageshow", searchHelp);
  }

  const controls = document.getElementById("guide-controls");
  if (!controls) return;
  const search = document.getElementById("guide-search");
  const category = document.getElementById("guide-category");
  const count = document.getElementById("guide-count");
  const normalize = s => s.toLowerCase().replace(/[\s\W_]+/g, "");
  const groups = [...document.querySelectorAll("#guide-list .seo-category")].map(group => ({
    group,
    cards: [...group.querySelectorAll("article")].map(card => ({
      card, text: normalize(group.querySelector("h3").textContent + " " + card.textContent)
    }))
  }));
  function filter() {
    const terms = search.value.trim().split(/\s+/).map(normalize);
    let total = 0;
    for (const {group, cards} of groups) {
      let matches = 0;
      for (const {card, text} of cards) {
        card.hidden = Boolean(category.value && category.value !== group.id) ||
          !terms.every(term => text.includes(term));
        if (!card.hidden) matches++;
      }
      group.hidden = !matches;
      total += matches;
    }
    count.textContent = total ? total + (total === 1 ? " guide" : " guides") :
      "No matches. Try a shorter search or clear the filters.";
  }
  controls.hidden = false;
  search.addEventListener("input", filter);
  category.addEventListener("change", filter);
  document.getElementById("guide-reset").addEventListener("click", () => {
    search.value = category.value = "";
    filter();
    search.focus();
  });
  window.addEventListener("pageshow", filter);
  filter();
})();

(() => {
  const form = document.querySelector(".ticket-form");
  if (!form) return;
  document.getElementById("ticket-error")?.focus({preventScroll:true});
  const button = form.querySelector("button[type=submit]");
  const label = button.textContent;
  function syncIncident() {
    if (!form.elements.incident) return;
    const needed = !["Account Deletion Request", "Technical Support"].includes(form.elements.category.value);
    for (const key of ["incident", "incident_time", "zone"]) {
      const field = form.elements[key];
      field.closest("label").hidden = !needed;
      field.disabled = !needed;
    }
    form.elements.incident.closest(".ticket-pair").hidden = !needed;
  }
  syncIncident();
  form.elements.category.addEventListener("change", syncIncident);
  form.addEventListener("submit", () => {
    button.disabled = true;
    button.textContent = "Saving…";
  });
  window.addEventListener("pageshow", () => {
    syncIncident();
    button.disabled = false;
    button.textContent = label;
  });
})();
