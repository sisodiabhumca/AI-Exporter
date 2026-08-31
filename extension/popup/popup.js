const ext = typeof globalThis.browser !== "undefined" ? globalThis.browser : globalThis.chrome;

const PLATFORMS = {
  chatgpt: { hosts: ["chatgpt.com", "chat.openai.com"], label: "ChatGPT", url: "https://chatgpt.com" },
  claude: { hosts: ["claude.ai"], label: "Claude", url: "https://claude.ai" },
  gemini: { hosts: ["gemini.google.com"], label: "Gemini", url: "https://gemini.google.com" },
  copilot: { hosts: ["copilot.microsoft.com"], label: "Copilot", url: "https://copilot.microsoft.com" },
  deepseek: { hosts: ["chat.deepseek.com"], label: "DeepSeek", url: "https://chat.deepseek.com" },
  grok: { hosts: ["grok.com"], label: "Grok", url: "https://grok.com" },
};

const exportBtn = document.getElementById("export-btn");
const statusEl = document.getElementById("status");
const mainForm = document.getElementById("main-form");
const notSupported = document.getElementById("not-supported");
const platformBadge = document.getElementById("platform-badge");
const subtitle = document.getElementById("subtitle");
const searchInput = document.getElementById("search-query");
const projectSelect = document.getElementById("project-select");
const scopeRadios = document.querySelectorAll('input[name="scope"]');
const chatgptOnlyEls = document.querySelectorAll("[data-chatgpt-only]");
const copilotRestrictedEls = document.querySelectorAll("[data-copilot-restricted]");
const copilotScopeHint = document.getElementById("copilot-scope-hint");
const feedbackNotes = document.getElementById("feedback-notes");
const feedbackSteps = document.getElementById("feedback-steps");
const feedbackBtn = document.getElementById("feedback-btn");

let currentPlatform = null;
let projectsLoaded = false;

function prefillFeedback(errorText) {
  if (!errorText || feedbackNotes.value.trim()) return;
  feedbackNotes.value = errorText;
  feedbackNotes.focus();
}

function storageGet(keys) {
  const r = ext.storage.local.get(keys);
  if (r?.then) return r;
  return new Promise((resolve) => ext.storage.local.get(keys, resolve));
}

function storageSet(items) {
  const r = ext.storage.local.set(items);
  if (r?.then) return r;
  return new Promise((resolve) => ext.storage.local.set(items, resolve));
}

function detectPlatform(url) {
  try {
    const host = new URL(url).hostname;
    for (const [id, cfg] of Object.entries(PLATFORMS)) {
      if (cfg.hosts.some((h) => host === h || host.endsWith(`.${h}`))) {
        return { id, ...cfg };
      }
    }
  } catch {
    // ignore
  }
  return null;
}

async function getActiveTab() {
  const tabs = await ext.tabs.query({ active: true, currentWindow: true });
  return tabs[0];
}

function sendTabMessage(tabId, message) {
  const result = ext.tabs.sendMessage(tabId, message);
  if (result && typeof result.then === "function") return result;
  return new Promise((resolve, reject) => {
    ext.tabs.sendMessage(tabId, message, (response) => {
      const err = ext.runtime?.lastError;
      if (err) reject(new Error(err.message));
      else resolve(response);
    });
  });
}

async function loadProjects() {
  if (projectsLoaded || currentPlatform?.id !== "chatgpt") return;

  const tab = await getActiveTab();
  projectSelect.disabled = true;
  projectSelect.innerHTML = '<option value="">Loading Projects...</option>';

  const response = await sendTabMessage(tab.id, {
    type: "AI_EXPORTER_LIST_PROJECTS",
  });

  if (!response?.success) {
    projectSelect.innerHTML = '<option value="">Could not load Projects</option>';
    projectSelect.disabled = false;
    throw new Error(response?.error || "Could not load ChatGPT Projects.");
  }

  projectSelect.innerHTML = '<option value="">Select a ChatGPT Project...</option>';
  for (const project of response.projects || []) {
    const option = document.createElement("option");
    option.value = project.id;
    option.textContent = project.name;
    projectSelect.appendChild(option);
  }

  projectSelect.disabled = false;
  projectsLoaded = true;
}

function getSelectedFormats() {
  return [...document.querySelectorAll('input[name="format"]:checked')].map((el) => el.value);
}

function setSelectedFormats(formats) {
  document.querySelectorAll('input[name="format"]').forEach((el) => {
    el.checked = formats.includes(el.value);
  });
}

function getScope() {
  return document.querySelector('input[name="scope"]:checked')?.value || "all";
}

function updatePlatformUI(platform) {
  currentPlatform = platform;
  const isChatgpt = platform?.id === "chatgpt";
  const isCopilot = platform?.id === "copilot";

  chatgptOnlyEls.forEach((el) => {
    el.classList.toggle("hidden", !isChatgpt);
    if (!isChatgpt && el.querySelector('input[type="checkbox"]')) {
      el.querySelector('input[type="checkbox"]').checked = false;
    }
  });

  copilotRestrictedEls.forEach((el) => el.classList.toggle("hidden", isCopilot));
  copilotScopeHint?.classList.toggle("hidden", !isCopilot);
  if (isCopilot) {
    const currentRadio = document.querySelector('input[name="scope"][value="current"]');
    if (currentRadio) currentRadio.checked = true;
  }

  if (platform) {
    platformBadge.textContent = platform.label;
    platformBadge.classList.remove("hidden");
    subtitle.textContent = `Export ${platform.label} → portable formats`;
    exportBtn.textContent = `Export ${platform.label} conversations`;
  }
}

scopeRadios.forEach((radio) => {
  radio.addEventListener("change", async () => {
    const scope = getScope();
    searchInput.classList.toggle("hidden", scope !== "search");
    projectSelect.classList.toggle("hidden", scope !== "project");

    if (scope === "project" && currentPlatform?.id === "chatgpt" && !projectsLoaded) {
      try {
        await loadProjects();
      } catch (err) {
        statusEl.textContent = err?.message || "Could not load ChatGPT Projects.";
        statusEl.classList.add("status-error");
        statusEl.classList.remove("hidden");
      }
    }
  });
});

async function loadPrefs() {
  const { userPrefs, exportSchedule } = await storageGet(["userPrefs", "exportSchedule"]);
  const prefs = userPrefs || {};
  const schedule = exportSchedule || {};

  if (prefs.formats?.length) setSelectedFormats(prefs.formats);
  if (prefs.includeFiles !== undefined) {
    document.getElementById("include-files").checked = prefs.includeFiles;
  }
  if (prefs.includeTimestamps !== undefined) {
    document.getElementById("include-timestamps").checked = prefs.includeTimestamps;
  }
  if (prefs.preserveCitations !== undefined) {
    document.getElementById("preserve-citations").checked = prefs.preserveCitations;
  }
  if (prefs.complianceManifest !== undefined) {
    document.getElementById("compliance-manifest").checked = prefs.complianceManifest;
  }
  if (prefs.includeToc !== undefined) {
    document.getElementById("include-toc").checked = prefs.includeToc;
  }
  if (prefs.filenameTemplate) {
    document.getElementById("filename-template").value = prefs.filenameTemplate;
  }
  if (prefs.ragChunkSize) {
    document.getElementById("rag-chunk-size").value = prefs.ragChunkSize;
  }
  if (prefs.ragChunkStrategy) {
    document.getElementById("rag-chunk-strategy").value = prefs.ragChunkStrategy;
  }

  document.getElementById("schedule-enabled").checked = !!schedule.enabled;
  if (schedule.intervalHours) {
    document.getElementById("schedule-interval").value = String(schedule.intervalHours);
  }
}

async function savePrefs() {
  const formats = getSelectedFormats();
  const scheduleEnabled = document.getElementById("schedule-enabled").checked;
  const intervalHours = parseInt(document.getElementById("schedule-interval").value, 10) || 168;

  await storageSet({
    userPrefs: {
      formats,
      includeFiles: document.getElementById("include-files").checked,
      includeTimestamps: document.getElementById("include-timestamps").checked,
      preserveCitations: document.getElementById("preserve-citations").checked,
      complianceManifest: document.getElementById("compliance-manifest").checked,
      includeToc: document.getElementById("include-toc").checked,
      filenameTemplate: document.getElementById("filename-template").value.trim() || "{title}_{id}",
      ragChunkSize: parseInt(document.getElementById("rag-chunk-size").value, 10) || 2000,
      ragChunkStrategy: document.getElementById("rag-chunk-strategy").value,
    },
    exportSchedule: {
      enabled: scheduleEnabled,
      intervalHours,
      platform: currentPlatform?.id || "chatgpt",
      scope: "new",
      formats,
    },
  });

  if (ext.alarms) {
    await ext.alarms.clear("ai-exporter-scheduled");
    if (scheduleEnabled) {
      await ext.alarms.create("ai-exporter-scheduled", {
        periodInMinutes: Math.max(60, intervalHours * 60),
      });
    }
  }
}

async function init() {
  await loadPrefs();
  const tab = await getActiveTab();
  const platform = tab?.url ? detectPlatform(tab.url) : null;

  if (!platform) {
    notSupported.classList.remove("hidden");
    mainForm.classList.add("hidden");
    return;
  }

  notSupported.classList.add("hidden");
  mainForm.classList.remove("hidden");
  updatePlatformUI(platform);
}

exportBtn.addEventListener("click", async () => {
  const formats = getSelectedFormats();
  if (!formats.length) {
    statusEl.textContent = "Select at least one format.";
    statusEl.classList.remove("hidden");
    return;
  }

  const scope = getScope();
  const searchQuery = scope === "search" ? searchInput.value.trim() : "";
  const projectId = scope === "project" ? projectSelect.value : "";

  if (scope === "project" && !projectId) {
    statusEl.textContent = "Select a ChatGPT Project.";
    statusEl.classList.add("status-error");
    statusEl.classList.remove("hidden");
    return;
  }

  if (scope === "search" && !searchQuery) {
    statusEl.textContent = "Enter a search keyword.";
    statusEl.classList.remove("hidden");
    return;
  }

  exportBtn.disabled = true;
  statusEl.textContent = `Starting export on ${currentPlatform?.label || "AI"} tab...`;
  statusEl.classList.remove("hidden");

  const tab = await getActiveTab();

  try {
    await savePrefs();
    const response = await sendTabMessage(tab.id, {
      type: "AI_EXPORTER_START",
      options: {
        scope,
        projectId,
        searchQuery,
        formats,
        includeFiles: document.getElementById("include-files").checked,
        includeTimestamps: document.getElementById("include-timestamps").checked,
        preserveCitations: document.getElementById("preserve-citations").checked,
        complianceManifest: document.getElementById("compliance-manifest").checked,
        includeToc: document.getElementById("include-toc").checked,
        filenameTemplate: document.getElementById("filename-template").value.trim() || "{title}_{id}",
        ragChunkSize: parseInt(document.getElementById("rag-chunk-size").value, 10) || 2000,
        ragChunkStrategy: document.getElementById("rag-chunk-strategy").value,
      },
    });

    if (response?.success) {
      statusEl.classList.remove("status-error");
      if (response.count === 0 && response.failed) {
        const errDetail = response.errors?.[0]?.error;
        statusEl.textContent = errDetail
          ? `Export failed: ${errDetail}`
          : `Export failed for ${response.failed} conversation${response.failed === 1 ? "" : "s"}.`;
        statusEl.classList.add("status-error");
        prefillFeedback(statusEl.textContent);
      } else if (response.count === 0) {
        statusEl.textContent = "No conversations to export.";
      } else {
        statusEl.textContent = `Exported ${response.count} conversation${response.count === 1 ? "" : "s"}. Check downloads.`;
        if (response.failed) {
          statusEl.textContent += ` (${response.failed} failed)`;
          prefillFeedback(response.errors?.[0]?.error || statusEl.textContent);
        }
      }
    } else if (response?.cancelled) {
      statusEl.classList.remove("status-error");
      statusEl.textContent = "Export cancelled.";
    } else {
      statusEl.textContent = response?.error || "Export failed.";
      statusEl.classList.add("status-error");
      prefillFeedback(statusEl.textContent);
    }
  } catch (err) {
    statusEl.textContent = `Could not connect. Refresh ${currentPlatform?.url || "the page"} and try again.`;
    statusEl.classList.add("status-error");
    prefillFeedback(err?.message || statusEl.textContent);
  }

  exportBtn.disabled = false;
});

feedbackBtn?.addEventListener("click", async () => {
  const tab = await getActiveTab();
  try {
    const result = await AIExporter.feedback.openIssue({
      userNotes: feedbackNotes?.value.trim(),
      steps: feedbackSteps?.value.trim(),
      platformLabel: currentPlatform?.label,
      url: tab?.url,
    });
    statusEl.textContent = result.message;
    statusEl.classList.remove("hidden", "status-error");
  } catch (err) {
    statusEl.textContent = err?.message || "Could not open GitHub. Try again or visit the repo issues page.";
    statusEl.classList.add("status-error");
    statusEl.classList.remove("hidden");
  }
});

init();
