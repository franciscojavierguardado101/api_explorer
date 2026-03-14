((Drupal, once) => {
  'use strict';

  // ── State ───────────────────────────────────────────────────
  let currentMethod = 'GET';
  let lastResponse  = null;
  let startTime     = null;

  // ── DOM helpers ─────────────────────────────────────────────
  const $  = (sel, ctx = document) => ctx.querySelector(sel);
  const $$ = (sel, ctx = document) => [...ctx.querySelectorAll(sel)];
  const show = el => el && (el.style.display = '');
  const hide = el => el && (el.style.display = 'none');

  // ── Bootstrap ────────────────────────────────────────────────
  Drupal.behaviors.apiExplorer = {
    attach(context) {
      once('api-explorer', '.apx-wrap', context).forEach(wrap => {
        initMethodTabs(wrap);
        initHeadersEditor(wrap);
        initStartButton(wrap);
        initReset(wrap);
        initResultTabs(wrap);
        initDownload(wrap);
      });
    }
  };

  // ── Method tabs ──────────────────────────────────────────────
  function initMethodTabs(wrap) {
    $$('.apx-method-tab', wrap).forEach(btn => {
      btn.addEventListener('click', () => {
        $$('.apx-method-tab', wrap).forEach(b => b.classList.remove('apx-method-tab--active'));
        btn.classList.add('apx-method-tab--active');
        currentMethod = btn.dataset.method;
        // Show body editor for mutating methods
        const bodyRow = $('#apx-body-row', wrap);
        ['POST','PUT','PATCH'].includes(currentMethod) ? show(bodyRow) : hide(bodyRow);
      });
    });
  }

  // ── Headers editor ───────────────────────────────────────────
  function initHeadersEditor(wrap) {
    $('#apx-add-header', wrap).addEventListener('click', () => {
      addHeaderRow(wrap);
    });
  }

  function addHeaderRow(wrap, key = '', value = '') {
    const list = $('#apx-headers-list', wrap);
    const row  = document.createElement('div');
    row.className = 'apx-header-row';
    row.innerHTML = `
      <input class="apx-input apx-hdr-key"   placeholder="Header name"  value="${esc(key)}"   spellcheck="false" />
      <input class="apx-input apx-hdr-value" placeholder="Header value" value="${esc(value)}" spellcheck="false" />
      <button class="apx-header-row__remove" title="Remove">×</button>
    `;
    row.querySelector('.apx-header-row__remove').addEventListener('click', () => row.remove());
    list.appendChild(row);
  }

  function collectHeaders(wrap) {
    const headers = {};
    $$('.apx-header-row', wrap).forEach(row => {
      const k = row.querySelector('.apx-hdr-key').value.trim();
      const v = row.querySelector('.apx-hdr-value').value.trim();
      if (k) headers[k] = v;
    });
    return headers;
  }

  // ── Start ────────────────────────────────────────────────────
  function initStartButton(wrap) {
    $('#apx-start', wrap).addEventListener('click', () => run(wrap));
    $('#apx-url', wrap).addEventListener('keydown', e => {
      if (e.key === 'Enter') run(wrap);
    });
  }

  async function run(wrap) {
    const url = $('#apx-url', wrap).value.trim();
    if (!url) {
      showError(wrap, 'Please enter an endpoint URL.');
      return;
    }

    // Reset results
    hide($('#apx-results', wrap));
    hide($('#apx-error', wrap));
    hide($('#apx-status-bar', wrap));
    hide($('#apx-download', wrap));
    show($('#apx-loading', wrap));

    const startBtn = $('#apx-start', wrap);
    startBtn.disabled = true;
    startTime = Date.now();

    const body = {
      url,
      method: currentMethod,
      headers: collectHeaders(wrap),
    };

    const rawBody = $('#apx-body', wrap)?.value?.trim();
    if (rawBody && ['POST','PUT','PATCH'].includes(currentMethod)) {
      body.body = rawBody;
    }

    try {
      const res = await fetch('/api-explorer/fetch', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'XMLHttpRequest',
        },
        body: JSON.stringify(body),
      });

      const elapsed = Date.now() - startTime;
      const data    = await res.json();

      hide($('#apx-loading', wrap));
      startBtn.disabled = false;

      if (data.error) {
        showError(wrap, data.error);
        return;
      }

      lastResponse = data;
      renderStatusBar(wrap, data, elapsed);
      renderResults(wrap, data);

    } catch (err) {
      hide($('#apx-loading', wrap));
      startBtn.disabled = false;
      showError(wrap, 'Network error: ' + err.message);
    }
  }

  // ── Status bar ───────────────────────────────────────────────
  function renderStatusBar(wrap, data, elapsed) {
    const bar    = $('#apx-status-bar', wrap);
    const badge  = $('#apx-status-badge', wrap);
    const urlEl  = $('#apx-status-url', wrap);
    const timeEl = $('#apx-status-time', wrap);

    const s = data.status;
    badge.textContent = s;
    badge.className   = 'apx-status-bar__badge';
    if (s >= 200 && s < 300) badge.classList.add('apx-status-bar__badge--ok');
    else if (s >= 400 && s < 500) badge.classList.add('apx-status-bar__badge--err');
    else badge.classList.add('apx-status-bar__badge--warn');

    urlEl.textContent  = data.url;
    timeEl.textContent = elapsed + 'ms · ' + data.timestamp;

    show(bar);
    show($('#apx-download', wrap));
  }

  // ── Results rendering ────────────────────────────────────────
  function renderResults(wrap, data) {
    // Raw
    $('#apx-raw', wrap).textContent = data.parsed
      ? JSON.stringify(data.parsed, null, 2)
      : data.raw;

    // Response headers
    const hBody = $('#apx-headers-body', wrap);
    hBody.innerHTML = '';
    Object.entries(data.headers || {}).forEach(([k, v]) => {
      const tr = document.createElement('tr');
      tr.innerHTML = `<td>${esc(k)}</td><td>${esc(v)}</td>`;
      hBody.appendChild(tr);
    });

    // Table
    const tableWrap = $('#apx-table-wrap', wrap);
    tableWrap.innerHTML = '';

    if (data.parsed) {
      const rows = normalizeToRows(data.parsed);
      if (rows.length > 0) {
        tableWrap.appendChild(buildTable(rows));
      } else {
        tableWrap.innerHTML = `<div class="apx-nojson"><strong>Empty response</strong>The API returned an empty object or array.</div>`;
      }
    } else {
      tableWrap.innerHTML = `<div class="apx-nojson"><strong>Non-JSON response</strong>This endpoint returned <code>${esc(data.content_type || 'unknown')}</code> content.<br>View the raw response in the Raw JSON tab.</div>`;
    }

    // Activate table tab
    activateTab(wrap, 'table');
    show($('#apx-results', wrap));
  }

  // ── Normalize JSON to flat row array ─────────────────────────
  function normalizeToRows(parsed) {
    // Array of objects — the ideal case
    if (Array.isArray(parsed)) {
      const items = parsed.filter(i => typeof i === 'object' && i !== null);
      if (items.length) return items.map(flattenObject);
      // Array of primitives
      return parsed.map((v, i) => ({ '#': i + 1, value: v }));
    }

    // Single object — look for a nested array first
    if (typeof parsed === 'object' && parsed !== null) {
      // Search up to 2 levels for an array value
      for (const [, val] of Object.entries(parsed)) {
        if (Array.isArray(val) && val.length > 0 && typeof val[0] === 'object') {
          return val.map(flattenObject);
        }
        if (typeof val === 'object' && val !== null) {
          for (const [, inner] of Object.entries(val)) {
            if (Array.isArray(inner) && inner.length > 0 && typeof inner[0] === 'object') {
              return inner.map(flattenObject);
            }
          }
        }
      }
      // Fall back: wrap single object
      return [flattenObject(parsed)];
    }

    return [];
  }

  function flattenObject(obj, prefix = '', depth = 0) {
    const out = {};
    if (typeof obj !== 'object' || obj === null) return { value: obj };

    for (const [k, v] of Object.entries(obj)) {
      const key = prefix ? `${prefix}.${k}` : k;
      if (depth < 2 && typeof v === 'object' && v !== null && !Array.isArray(v)) {
        Object.assign(out, flattenObject(v, key, depth + 1));
      } else {
        out[key] = v;
      }
    }
    return out;
  }

  function buildTable(rows) {
    const cols = [...new Set(rows.flatMap(r => Object.keys(r)))];
    const table = document.createElement('table');
    table.className = 'apx-table';

    const thead = document.createElement('thead');
    thead.innerHTML = `<tr>${cols.map(c => `<th title="${esc(c)}">${esc(c)}</th>`).join('')}</tr>`;
    table.appendChild(thead);

    const tbody = document.createElement('tbody');
    rows.forEach(row => {
      const tr = document.createElement('tr');
      cols.forEach(col => {
        const td  = document.createElement('td');
        const val = row[col];
        if (val === null || val === undefined) {
          td.textContent = 'null';
          td.className = 'apx-td--null';
        } else if (typeof val === 'boolean') {
          td.textContent = String(val);
          td.className = 'apx-td--bool';
        } else if (typeof val === 'number') {
          td.textContent = val;
          td.className = 'apx-td--num';
        } else if (typeof val === 'object') {
          td.textContent = JSON.stringify(val);
          td.className = 'apx-td--nested';
        } else {
          td.textContent = val;
        }
        td.title = td.textContent;
        tr.appendChild(td);
      });
      tbody.appendChild(tr);
    });

    table.appendChild(tbody);
    return table;
  }

  // ── Result tabs ───────────────────────────────────────────────
  function initResultTabs(wrap) {
    $$('.apx-rtab', wrap).forEach(tab => {
      tab.addEventListener('click', () => activateTab(wrap, tab.dataset.tab));
    });
  }

  function activateTab(wrap, name) {
    $$('.apx-rtab', wrap).forEach(t => t.classList.toggle('apx-rtab--active', t.dataset.tab === name));
    const panes = { table: '#apx-tab-table', raw: '#apx-tab-raw', headers: '#apx-tab-headers' };
    Object.entries(panes).forEach(([key, sel]) => {
      const el = $(sel, wrap);
      el && (el.style.display = key === name ? '' : 'none');
    });
  }

  // ── Download CSV ──────────────────────────────────────────────
  function initDownload(wrap) {
    $('#apx-download', wrap).addEventListener('click', () => {
      if (!lastResponse) return;
      const rows = lastResponse.parsed ? normalizeToRows(lastResponse.parsed) : [];
      if (!rows.length) {
        // Fallback: download raw
        downloadFile('api-response.txt', lastResponse.raw || '', 'text/plain');
        return;
      }
      const cols = [...new Set(rows.flatMap(r => Object.keys(r)))];
      const csvLines = [
        cols.map(csvCell).join(','),
        ...rows.map(row => cols.map(c => csvCell(row[c] ?? '')).join(','))
      ];
      const filename = hostnameFromUrl(lastResponse.url) + '-' + Date.now() + '.csv';
      downloadFile(filename, csvLines.join('\r\n'), 'text/csv');
    });
  }

  function csvCell(val) {
    const s = typeof val === 'object' ? JSON.stringify(val) : String(val ?? '');
    return '"' + s.replace(/"/g, '""') + '"';
  }

  function downloadFile(name, content, type) {
    const blob = new Blob([content], { type });
    const a    = document.createElement('a');
    a.href     = URL.createObjectURL(blob);
    a.download = name;
    a.click();
    URL.revokeObjectURL(a.href);
  }

  function hostnameFromUrl(url) {
    try { return new URL(url).hostname.replace(/\./g, '-'); } catch { return 'api-response'; }
  }

  // ── Reset ────────────────────────────────────────────────────
  function initReset(wrap) {
    $('#apx-reset', wrap).addEventListener('click', () => {
      $('#apx-url', wrap).value = '';
      $('#apx-body', wrap) && ($('#apx-body', wrap).value = '');
      $('#apx-headers-list', wrap).innerHTML = '';
      hide($('#apx-results', wrap));
      hide($('#apx-status-bar', wrap));
      hide($('#apx-error', wrap));
      hide($('#apx-loading', wrap));
      hide($('#apx-body-row', wrap));
      $$('.apx-method-tab', wrap).forEach(b => b.classList.remove('apx-method-tab--active'));
      wrap.querySelector('[data-method="GET"]').classList.add('apx-method-tab--active');
      currentMethod = 'GET';
      lastResponse  = null;
      $('#apx-url', wrap).focus();
    });
  }

  // ── Error ────────────────────────────────────────────────────
  function showError(wrap, msg) {
    hide($('#apx-loading', wrap));
    const err = $('#apx-error', wrap);
    $('#apx-error-msg', wrap).textContent = msg;
    show(err);
  }

  // ── Util ──────────────────────────────────────────────────────
  function esc(str) {
    return String(str ?? '')
      .replace(/&/g,'&amp;').replace(/</g,'&lt;')
      .replace(/>/g,'&gt;').replace(/"/g,'&quot;');
  }

})(Drupal, once);
