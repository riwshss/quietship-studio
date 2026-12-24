// PageSnap Lead Clipper — Chrome Manifest V3 Popup Controller
const STORAGE_KEY = 'pagesnap_clipped_leads';

const clipBtn = document.getElementById('clipBtn');
const tagSelect = document.getElementById('tagSelect');
const statusMsg = document.getElementById('statusMsg');
const leadCount = document.getElementById('leadCount');
const leadList = document.getElementById('leadList');
const clearBtn = document.getElementById('clearBtn');
const exportCsvBtn = document.getElementById('exportCsvBtn');
const exportJsonBtn = document.getElementById('exportJsonBtn');

function extractPageDetails() {
  const emailRe = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g;
  const mailto = document.querySelector('a[href^="mailto:"]');
  let email = '';
  if (mailto) {
    email = mailto.getAttribute('href').replace(/^mailto:/i, '').split('?')[0].trim().toLowerCase();
  }
  if (!email) {
    const matches = (document.body.innerText || '').match(emailRe);
    if (matches && matches.length > 0) {
      email = matches[0].toLowerCase();
    }
  }
  return {
    title: (document.title || 'Untitled Page').trim(),
    url: window.location.href,
    domain: window.location.hostname,
    email: email || 'not-found'
  };
}

async function getSavedLeads() {
  const data = await chrome.storage.local.get(STORAGE_KEY);
  return Array.isArray(data[STORAGE_KEY]) ? data[STORAGE_KEY] : [];
}

async function setSavedLeads(leads) {
  await chrome.storage.local.set({ [STORAGE_KEY]: leads });
  renderLeads(leads);
}

function escapeHtml(text) {
  return String(text)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function renderLeads(leads) {
  leadCount.textContent = `${leads.length} saved`;
  if (!leads.length) {
    leadList.innerHTML = '<li class="lead-meta">No pages clipped yet.</li>';
    return;
  }
  leadList.innerHTML = leads
    .map(
      (item) => `<li class="lead-item">
        <div class="lead-item-top">
          <span class="lead-title">${escapeHtml(item.title)}</span>
          <span class="lead-tag">${escapeHtml(item.tag)}</span>
        </div>
        <div class="lead-meta">${escapeHtml(item.email)} · ${escapeHtml(item.domain)}</div>
      </li>`
    )
    .join('');
}

function triggerDownload(filename, content, mimeType) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

clipBtn.addEventListener('click', async () => {
  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (!tab || !tab.id) {
      statusMsg.textContent = 'No active tab detected.';
      return;
    }
    const [{ result }] = await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      func: extractPageDetails
    });

    const leads = await getSavedLeads();
    const record = {
      ...result,
      tag: tagSelect.value,
      clippedAt: new Date().toISOString()
    };
    leads.unshift(record);
    await setSavedLeads(leads);
    statusMsg.textContent = `Clipped "${record.title}" (${record.email}).`;
  } catch (err) {
    statusMsg.textContent = `Cannot clip this page: ${err.message}`;
  }
});

clearBtn.addEventListener('click', async () => {
  await setSavedLeads([]);
  statusMsg.textContent = 'Cleared saved clips.';
});

exportCsvBtn.addEventListener('click', async () => {
  const leads = await getSavedLeads();
  if (!leads.length) {
    statusMsg.textContent = 'Clip at least one page before exporting.';
    return;
  }
  const fields = ['title', 'email', 'domain', 'url', 'tag', 'clippedAt'];
  const esc = (v) => {
    const s = String(v || '');
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const csv = [fields.join(','), ...leads.map((l) => fields.map((f) => esc(l[f])).join(','))].join('\n');
  triggerDownload('pagesnap-leads.csv', csv + '\n', 'text/csv;charset=utf-8;');
  statusMsg.textContent = `Exported ${leads.length} lead(s) to CSV.`;
});

exportJsonBtn.addEventListener('click', async () => {
  const leads = await getSavedLeads();
  if (!leads.length) {
    statusMsg.textContent = 'Clip at least one page before exporting.';
    return;
  }
  triggerDownload('pagesnap-leads.json', JSON.stringify(leads, null, 2) + '\n', 'application/json');
  statusMsg.textContent = `Exported ${leads.length} lead(s) to JSON.`;
});

getSavedLeads().then(renderLeads);
