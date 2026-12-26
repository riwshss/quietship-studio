/* QuietShip Studio — 100% Client-Side B2B Lead CSV Cleaner
 * Faithful browser port of oss-leadgen/b2b-lead-csv-cleaner/clean_leads.py
 * Zero dependencies · UTF-8 BOM safe · RFC 4180 CSV parser & serializer
 */

(function () {
  "use strict";

  const OUTPUT_FIELDS = ["full_name", "email", "phone", "company", "source"];
  const REJECTED_FIELDS = ["source_row", "reject_reason", ...OUTPUT_FIELDS];

  const COLUMN_ALIASES = {
    full_name: ["full_name", "fullname", "name", "contact_name", "lead_name"],
    first_name: ["first_name", "firstname", "fname", "given_name"],
    last_name: ["last_name", "lastname", "lname", "surname", "family_name"],
    email: ["email", "email_address", "work_email", "business_email", "e_mail", "mail"],
    phone: ["phone", "phone_number", "tel", "telephone", "mobile", "cell", "work_phone"],
    company: [
      "company",
      "company_name",
      "organization",
      "organisation",
      "org",
      "account",
      "business",
      "employer",
    ],
    source: ["source", "lead_source", "channel", "origin", "utm_source"],
  };

  const ROLE_EMAIL_PREFIXES = new Set([
    "info",
    "admin",
    "administrator",
    "noreply",
    "no-reply",
    "donotreply",
    "do-not-reply",
    "support",
    "sales",
    "hello",
    "contact",
    "billing",
    "office",
    "team",
    "marketing",
    "help",
    "press",
    "careers",
    "jobs",
  ]);

  const COMPANY_ACRONYMS = new Set([
    "hq",
    "llc",
    "llp",
    "inc",
    "ltd",
    "io",
    "ai",
    "saas",
    "api",
    "usa",
    "uk",
    "eu",
  ]);

  const EMAIL_RE = /^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$/;
  const WHITESPACE_RE = /\s+/g;
  const DIGITS_RE = /\D+/g;
  const LETTER_RE = /[A-Za-z\u00C0-\u024F\u0400-\u04FF]/;

  // Embedded copy of oss-leadgen/b2b-lead-csv-cleaner/examples/sample_messy_leads.csv (24 data rows)
  const SAMPLE_CSV = [
    "Full Name,Email Address,Phone Number,Organization,Lead Source",
    '"  ALICE   chen ","  ALICE.CHEN@AcmeLabs.example ","(415) 555.0192","  acme labs llc ","LinkedIn"',
    '"marcus vance","Marcus.Vance@NorthstarHQ.example","+1 212-555-0148","ORBITAL AI HQ","Webinar"',
    '"Alice Chen","alice.chen@acmelabs.example","4155550192","Acme Labs LLC","CSV Import"',
    '"  priya  NAIR","priya.nair@kestrelops.example","1-646-555-0134","  kestrel ops io ","Inbound"',
    '"Ghost Lead","","(310) 555-0181","Ghost Corp","Scraper"',
    '"david KIM","DAVID.KIM@VERDANT.example","312.555.0177","","Referral"',
    '"David Kim","david.kim@verdant.example","(312) 555-0177","Verdant Dev","Referral"',
    '"  elena rodriguez ","elena@solaris-agency.example","  +1 (512) 555 0163 ","Solaris Agency","Webinar"',
    '"Broken Email","not-an-email-address","4085550122","Test Co","Scraper"',
    '"  TOMASZ  kowalski","Tomasz@BalticCloud.example","999-bad-num","Baltic Cloud","Outbound"',
    '"hannah o\'connor","  hannah.oconnor@harborhealth.example","(617) 555-0155","Harbor Health","Inbound"',
    '"Generic Inbox","info@acmelabs.example","(415) 555-0101","Acme Labs LLC","Website"',
    '"Admin Alias","ADMIN@kestrelops.example","","Kestrel Ops IO","Scraper"',
    '"Support Desk","support@brightledger.example","(206) 555-0144","BrightLedger","Inbound"',
    '"No Reply Bot","noreply@relaygrid.example","","RelayGrid","Newsletter"',
    '"Sales Team","sales@verdant.example","+1 312-555-0188","Verdant Dev","Outbound"',
    '"MARCUS VANCE","marcus.vance@northstarhq.example","","ORBITAL AI HQ","Newsletter"',
    '"  kenji sato ","KENJI.SATO@PIXELFORGE.example","+81 3-5550-0192","  PixelForge Studio ","LinkedIn"',
    '"oliver grant","oliver.grant@thamesdata.example","+44 20 7946 0958","thames data ltd","Conference"',
    '"jean-luc martin","JEAN-LUC@LYONCLOUD.example","+33 1 55 50 01 47","LyonCloud","Inbound"',
    '"rachel   green","rachel.green@brightledger.example","","BrightLedger","Webinar"',
    '"Rachel Green","rachel.green@brightledger.example","206-555-0129","","Conference"',
    '"Bad Domain","alex@missing-tld","12345","Northbridge","Outbound"',
    '"   ","   ","","",""',
  ].join("\n");

  /* ---------- RFC 4180 CSV Parser & Serializer ---------- */

  function parseCsv(text) {
    let input = typeof text === "string" ? text : "";
    if (input.charCodeAt(0) === 0xfeff) {
      input = input.slice(1);
    }

    const rows = [];
    let row = [];
    let field = "";
    let inQuotes = false;

    for (let i = 0; i < input.length; i += 1) {
      const ch = input[i];

      if (inQuotes) {
        if (ch === '"') {
          if (i + 1 < input.length && input[i + 1] === '"') {
            field += '"';
            i += 1;
          } else {
            inQuotes = false;
          }
        } else {
          field += ch;
        }
      } else if (ch === '"') {
        if (field.length === 0) {
          inQuotes = true;
        } else {
          field += ch;
        }
      } else if (ch === ",") {
        row.push(field);
        field = "";
      } else if (ch === "\r") {
        if (i + 1 < input.length && input[i + 1] === "\n") {
          i += 1;
        }
        row.push(field);
        rows.push(row);
        row = [];
        field = "";
      } else if (ch === "\n") {
        row.push(field);
        rows.push(row);
        row = [];
        field = "";
      } else {
        field += ch;
      }
    }

    // Flush final row if there is content or pending commas
    if (field.length > 0 || row.length > 0) {
      row.push(field);
      rows.push(row);
    }

    return rows;
  }

  function escapeCsvCell(value) {
    const str = value == null ? "" : String(value);
    if (/[",\r\n]/.test(str)) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  }

  function toCsvString(fields, rowObjects) {
    const lines = [fields.map(escapeCsvCell).join(",")];
    for (const obj of rowObjects) {
      lines.push(fields.map((k) => escapeCsvCell(obj[k] ?? "")).join(","));
    }
    return lines.join("\r\n") + "\r\n";
  }

  /* ---------- Normalization Rules (Exact Port of clean_leads.py) ---------- */

  function canonicalHeader(header) {
    return (header || "")
      .replace(/^\ufeff/, "")
      .trim()
      .toLowerCase()
      .replace(/[\s\-/.]+/g, "_")
      .replace(/_+/g, "_")
      .replace(/^_+|_+$/g, "");
  }

  function detectColumnMap(fieldnames) {
    const normalizedLookup = {};
    for (const name of fieldnames) {
      if (name) {
        const key = canonicalHeader(name);
        // Match Python dict comprehension: last header wins if duplicate canonical names exist
        normalizedLookup[key] = name;
      }
    }
    const mapping = {};
    for (const [target, aliases] of Object.entries(COLUMN_ALIASES)) {
      for (const alias of aliases) {
        if (Object.prototype.hasOwnProperty.call(normalizedLookup, alias)) {
          mapping[target] = normalizedLookup[alias];
          break;
        }
      }
    }
    return mapping;
  }

  function collapseSpaces(value) {
    return (value || "").trim().replace(WHITESPACE_RE, " ");
  }

  function isPyUpper(str) {
    return LETTER_RE.test(str) && str === str.toUpperCase();
  }

  function isPyLower(str) {
    return LETTER_RE.test(str) && str === str.toLowerCase();
  }

  function pyCapitalize(str) {
    if (!str) return "";
    return str.charAt(0).toUpperCase() + str.slice(1).toLowerCase();
  }

  function capitalizePart(part) {
    if (!part) return "";
    if (part.includes("'")) {
      return part
        .split("'")
        .map((sub) => (sub ? pyCapitalize(sub) : ""))
        .join("'");
    }
    if (part.includes("-")) {
      return part
        .split("-")
        .map((sub) => (sub ? pyCapitalize(sub) : ""))
        .join("-");
    }
    return pyCapitalize(part);
  }

  function normalizeName(raw) {
    const cleaned = collapseSpaces(raw);
    if (!cleaned) return "";
    if (isPyUpper(cleaned) || isPyLower(cleaned)) {
      return cleaned.split(" ").map(capitalizePart).join(" ");
    }
    return cleaned
      .split(" ")
      .map((token) => (isPyUpper(token) || isPyLower(token) ? capitalizePart(token) : token))
      .join(" ");
  }

  function normalizeCompany(raw) {
    const cleaned = collapseSpaces(raw);
    if (!cleaned) return "";
    if (isPyLower(cleaned) || isPyUpper(cleaned)) {
      return cleaned
        .split(" ")
        .map((word) => {
          const stripped = word.replace(/[.,]+$/, "").toLowerCase();
          const suffix = word.slice(stripped.length);
          if (COMPANY_ACRONYMS.has(stripped)) {
            return stripped.toUpperCase() + suffix;
          }
          return capitalizePart(word.toLowerCase());
        })
        .join(" ");
    }
    return cleaned;
  }

  function normalizeEmail(raw) {
    const cleaned = collapseSpaces(raw).toLowerCase();
    if (!cleaned) return ["", "missing"];
    if (!EMAIL_RE.test(cleaned)) return [cleaned, "invalid"];
    return [cleaned, "valid"];
  }

  function isRoleEmail(email) {
    const at = email.indexOf("@");
    if (at === -1) return false;
    const localPart = email.slice(0, at).split("+", 1)[0];
    return ROLE_EMAIL_PREFIXES.has(localPart);
  }

  function normalizePhone(raw) {
    const cleaned = collapseSpaces(raw);
    if (!cleaned) return ["", "empty"];

    const digits = cleaned.replace(DIGITS_RE, "");

    // Explicit non-US international prefix (+CC... or 00CC...)
    if (cleaned.startsWith("+") && !digits.startsWith("1")) {
      if (digits.length >= 7 && digits.length <= 15) {
        return [`+${digits}`, "intl_preserved"];
      }
      return ["", "invalid"];
    }
    if (cleaned.startsWith("00") && digits.length >= 9) {
      const intlDigits = digits.slice(2);
      if (!intlDigits.startsWith("1") && intlDigits.length >= 7 && intlDigits.length <= 15) {
        return [`+${intlDigits}`, "intl_preserved"];
      }
    }

    // US / Canada (NANP) 10-digit or 11-digit starting with 1
    const nanpDigits = digits.length === 11 && digits.startsWith("1") ? digits.slice(1) : digits;
    if (nanpDigits.length === 10) {
      const formatted = `+1-${nanpDigits.slice(0, 3)}-${nanpDigits.slice(3, 6)}-${nanpDigits.slice(6, 10)}`;
      const status = formatted === cleaned ? "nanp_unchanged" : "nanp_normalized";
      return [formatted, status];
    }

    return ["", "invalid"];
  }

  function extractField(rowObj, colMap, key) {
    const colName = colMap[key];
    if (!colName) return "";
    return rowObj[colName] ?? "";
  }

  function cleanLeadsFromCsv(csvText, options) {
    const {
      fileName = "pasted_leads.csv",
      excludeRoleEmails = true,
      normalizeCasing = true,
    } = options || {};

    const parsedRows = parseCsv(csvText);
    if (!parsedRows.length || parsedRows[0].every((c) => !collapseSpaces(c))) {
      throw new Error("CSV input has no header row. Please paste or upload a CSV with column headers.");
    }

    const fieldnames = parsedRows[0].map((h) => h.replace(/^\ufeff/, ""));
    const colMap = detectColumnMap(fieldnames);
    if (!colMap.email) {
      throw new Error(
        `Could not detect an email column in headers: [${fieldnames.join(", ")}]. Expected one of: ${COLUMN_ALIASES.email.join(", ")}.`
      );
    }

    // Build list of row dicts matching Python's csv.DictReader
    const dataRows = [];
    for (let r = 1; r < parsedRows.length; r += 1) {
      const cells = parsedRows[r];
      const obj = {};
      for (let c = 0; c < fieldnames.length; c += 1) {
        obj[fieldnames[c]] = c < cells.length ? cells[c] : "";
      }
      dataRows.push({ sourceRow: r + 1, data: obj });
    }

    const detectedColumns = {};
    for (const [k, v] of Object.entries(colMap)) {
      if (OUTPUT_FIELDS.includes(k) || k === "first_name" || k === "last_name") {
        detectedColumns[k] = v;
      }
    }
    const mappedSourceHeaders = new Set(Object.values(detectedColumns));
    const unmappedHeaders = fieldnames.filter((h) => h && !mappedSourceHeaders.has(h));

    const stats = {
      input_file: fileName,
      processed_at_utc: new Date().toISOString().replace(/\.\d{3}Z$/, "Z"),
      detected_columns: detectedColumns,
      exclude_role_emails: Boolean(excludeRoleEmails),
      normalize_casing_whitespace: Boolean(normalizeCasing),
      raw_rows: dataRows.length,
      clean_rows: 0,
      rejected_rows: 0,
      duplicates_merged: 0,
      fields_backfilled: 0,
      dropped_blank_rows: 0,
      dropped_missing_email: 0,
      dropped_invalid_email: 0,
      dropped_role_emails: 0,
      emails_standardized: 0,
      names_standardized: 0,
      companies_standardized: 0,
      phones_normalized: 0,
      international_phones_preserved: 0,
      invalid_phones_cleared: 0,
      reject_reasons: {},
    };

    const bumpReject = (reason) => {
      stats.reject_reasons[reason] = (stats.reject_reasons[reason] || 0) + 1;
    };

    const deduped = new Map(); // emailKey -> { record, meta, sourceRow }
    const rejectedRows = [];

    for (const entry of dataRows) {
      const { sourceRow, data: row } = entry;
      const allValues = Object.values(row);

      if (!allValues.some((v) => collapseSpaces(v).length > 0)) {
        stats.dropped_blank_rows += 1;
        bumpReject("blank_row");
        rejectedRows.push({
          source_row: String(sourceRow),
          reject_reason: "blank_row",
          full_name: "",
          email: "",
          phone: "",
          company: "",
          source: "",
        });
        continue;
      }

      let rawName = extractField(row, colMap, "full_name");
      if (!rawName) {
        const first = collapseSpaces(extractField(row, colMap, "first_name"));
        const last = collapseSpaces(extractField(row, colMap, "last_name"));
        rawName = `${first} ${last}`.trim();
      }

      const rawEmail = extractField(row, colMap, "email");
      const rawPhone = extractField(row, colMap, "phone");
      const rawCompany = extractField(row, colMap, "company");
      const rawSource = extractField(row, colMap, "source");

      const [emailKey, emailStatus] = normalizeEmail(rawEmail);
      if (emailStatus === "missing" || emailStatus === "invalid") {
        const reason = emailStatus === "missing" ? "missing_email" : "invalid_email";
        if (emailStatus === "missing") stats.dropped_missing_email += 1;
        else stats.dropped_invalid_email += 1;
        bumpReject(reason);
        rejectedRows.push({
          source_row: String(sourceRow),
          reject_reason: reason,
          full_name: collapseSpaces(rawName),
          email: emailKey,
          phone: collapseSpaces(rawPhone),
          company: collapseSpaces(rawCompany),
          source: collapseSpaces(rawSource),
        });
        continue;
      }

      if (excludeRoleEmails && isRoleEmail(emailKey)) {
        stats.dropped_role_emails += 1;
        bumpReject("role_email");
        rejectedRows.push({
          source_row: String(sourceRow),
          reject_reason: "role_email",
          full_name: normalizeCasing ? normalizeName(rawName) : rawName,
          email: normalizeCasing ? emailKey : rawEmail,
          phone: normalizePhone(rawPhone)[0],
          company: normalizeCasing ? normalizeCompany(rawCompany) : rawCompany,
          source: normalizeCasing ? collapseSpaces(rawSource).toLowerCase() : rawSource,
        });
        continue;
      }

      const emailOut = normalizeCasing ? emailKey : rawEmail;
      if (emailOut !== rawEmail) {
        stats.emails_standardized += 1;
      }

      const fullName = normalizeCasing ? normalizeName(rawName) : rawName;
      if (fullName && fullName !== rawName) {
        stats.names_standardized += 1;
      }

      const company = normalizeCasing ? normalizeCompany(rawCompany) : rawCompany;
      if (company && company !== rawCompany) {
        stats.companies_standardized += 1;
      }

      const [phone, phoneStatus] = normalizePhone(rawPhone);
      if (phoneStatus === "nanp_normalized") {
        stats.phones_normalized += 1;
      } else if (phoneStatus === "intl_preserved") {
        stats.international_phones_preserved += 1;
      } else if (phoneStatus === "invalid") {
        stats.invalid_phones_cleared += 1;
      }

      const source = normalizeCasing ? collapseSpaces(rawSource).toLowerCase() : rawSource;

      const record = {
        full_name: fullName,
        email: emailOut,
        phone,
        company,
        source,
      };

      const meta = {
        full_name: {
          cleaned: Boolean(fullName && fullName !== rawName),
          raw: rawName,
          backfilledFrom: null,
        },
        email: {
          cleaned: emailOut !== rawEmail,
          raw: rawEmail,
          backfilledFrom: null,
        },
        phone: {
          cleaned: phoneStatus === "nanp_normalized",
          intl: phoneStatus === "intl_preserved",
          invalidCleared: phoneStatus === "invalid",
          raw: rawPhone,
          backfilledFrom: null,
        },
        company: {
          cleaned: Boolean(company && company !== rawCompany),
          raw: rawCompany,
          backfilledFrom: null,
        },
        source: {
          cleaned: Boolean(source && source !== rawSource),
          raw: rawSource,
          backfilledFrom: null,
        },
      };

      if (deduped.has(emailKey)) {
        stats.duplicates_merged += 1;
        const existing = deduped.get(emailKey);
        existing.mergedFrom.push(sourceRow);
        for (const field of ["full_name", "phone", "company", "source"]) {
          if (!existing.record[field] && record[field]) {
            existing.record[field] = record[field];
            existing.meta[field] = {
              ...meta[field],
              backfilledFrom: sourceRow,
            };
            stats.fields_backfilled += 1;
          }
        }
      } else {
        deduped.set(emailKey, {
          sourceRow,
          mergedFrom: [],
          record,
          meta,
        });
      }
    }

    const cleanedEntries = Array.from(deduped.values());
    const cleanedRows = cleanedEntries.map((e) => e.record);
    stats.clean_rows = cleanedRows.length;
    stats.rejected_rows = rejectedRows.length;

    return {
      fieldnames,
      unmappedHeaders,
      detectedColumns,
      cleanedEntries,
      cleanedRows,
      rejectedRows,
      stats,
    };
  }

  /* ---------- UI State & DOM Wiring ---------- */

  const els = {
    dropzone: document.getElementById("dropzone"),
    fileInput: document.getElementById("csvFileInput"),
    activeFilePill: document.getElementById("activeFilePill"),
    csvTextarea: document.getElementById("csvTextarea"),
    rowHint: document.getElementById("inputRowHint"),
    btnLoadSample: document.getElementById("btnLoadSample"),
    btnCleanPaste: document.getElementById("btnCleanPaste"),
    btnClear: document.getElementById("btnClear"),
    toggleRoleEmails: document.getElementById("toggleRoleEmails"),
    toggleNormalize: document.getElementById("toggleNormalize"),
    btnDlClean: document.getElementById("btnDownloadClean"),
    btnDlRejected: document.getElementById("btnDownloadRejected"),
    btnDlReport: document.getElementById("btnDownloadReport"),
    errorBanner: document.getElementById("errorBanner"),
    errorText: document.getElementById("errorText"),
    mappingStrip: document.getElementById("mappingStrip"),
    kpiRaw: document.getElementById("kpiRaw"),
    kpiClean: document.getElementById("kpiClean"),
    kpiDupes: document.getElementById("kpiDupes"),
    kpiBackfilled: document.getElementById("kpiBackfilled"),
    kpiRole: document.getElementById("kpiRole"),
    kpiRejected: document.getElementById("kpiRejected"),
    kpiRejectSub: document.getElementById("kpiRejectSub"),
    tabBtns: Array.from(document.querySelectorAll(".tab-btn")),
    tabPanes: Array.from(document.querySelectorAll(".tab-pane")),
    tabCountClean: document.getElementById("tabCountClean"),
    tabCountRejected: document.getElementById("tabCountRejected"),
    searchInput: document.getElementById("searchInput"),
    cleanLegend: document.getElementById("cleanLegend"),
    cleanTableBody: document.getElementById("cleanTableBody"),
    rejectedTableBody: document.getElementById("rejectedTableBody"),
    jsonReportPre: document.getElementById("jsonReportPre"),
    btnCopyJson: document.getElementById("btnCopyJson"),
    statsFootnote: document.getElementById("statsFootnote"),
  };

  let state = {
    sourceName: "sample_messy_leads.csv",
    rawCsv: SAMPLE_CSV,
    result: null,
    activeTab: "clean",
    searchQuery: "",
  };

  function escapeHtml(str) {
    return String(str ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function showError(msg) {
    els.errorText.textContent = msg;
    els.errorBanner.classList.add("visible");
  }

  function hideError() {
    els.errorBanner.classList.remove("visible");
    els.errorText.textContent = "";
  }

  function setDownloadsEnabled(enabled) {
    els.btnDlClean.disabled = !enabled;
    els.btnDlRejected.disabled = !enabled;
    els.btnDlReport.disabled = !enabled;
  }

  function updateTextareaHint() {
    const lines = els.csvTextarea.value
      ? els.csvTextarea.value.replace(/\r\n/g, "\n").split("\n").length
      : 0;
    els.rowHint.textContent = lines > 0 ? `${Math.max(0, lines - 1)} data lines` : "empty";
  }

  function renderMappingStrip(result) {
    const parts = ['<span class="mapping-label">Detected Column Mapping</span>'];
    if (!result) {
      parts.push('<span class="map-pill muted">Waiting for CSV input</span>');
      els.mappingStrip.innerHTML = parts.join("");
      return;
    }

    const keys = Object.keys(result.detectedColumns);
    for (const target of keys) {
      const src = result.detectedColumns[target];
      parts.push(
        `<span class="map-pill" title="Mapped source header '${escapeHtml(src)}' to output field '${escapeHtml(target)}'">` +
          `<span class="src">${escapeHtml(src)}</span>` +
          `<span class="arr">→</span>` +
          `<span class="dst">${escapeHtml(target)}</span>` +
          `</span>`
      );
    }

    if (result.unmappedHeaders.length > 0) {
      parts.push(
        `<span class="map-pill muted" title="Ignored headers: ${escapeHtml(result.unmappedHeaders.join(", "))}">+${result.unmappedHeaders.length} unmapped</span>`
      );
    }
    els.mappingStrip.innerHTML = parts.join("");
  }

  function renderCleanTable(result, query) {
    if (!result || result.cleanedEntries.length === 0) {
      els.cleanTableBody.innerHTML =
        '<tr><td colspan="6" class="empty-state">No clean leads matched the current rules.</td></tr>';
      return;
    }

    const q = (query || "").trim().toLowerCase();
    const filtered = q
      ? result.cleanedEntries.filter((entry) =>
          OUTPUT_FIELDS.some((k) => String(entry.record[k] || "").toLowerCase().includes(q))
        )
      : result.cleanedEntries;

    if (filtered.length === 0) {
      els.cleanTableBody.innerHTML = `<tr><td colspan="6" class="empty-state">No clean leads match "${escapeHtml(q)}".</td></tr>`;
      return;
    }

    const rowsHtml = filtered.map((entry, idx) => {
      const { record, meta, sourceRow, mergedFrom } = entry;
      const rowTitle =
        mergedFrom.length > 0
          ? `Row ${sourceRow} (merged duplicate${mergedFrom.length > 1 ? "s" : ""}: row ${mergedFrom.join(", ")})`
          : `Source row ${sourceRow}`;

      const buildCell = (field, isMono) => {
        const val = record[field];
        const m = meta[field];
        let tdClass = "";
        let badges = "";
        let title = "";

        if (m.backfilledFrom) {
          tdClass = "cell-backfilled";
          badges += `<span class="badge-micro badge-backfill" title="Backfilled from duplicate row #${m.backfilledFrom}">backfill #${m.backfilledFrom}</span>`;
          title = `Backfilled from row #${m.backfilledFrom}${m.raw && m.raw !== val ? ` (raw: "${m.raw}")` : ""}`;
        } else if (field === "phone" && m.intl) {
          tdClass = "cell-cleaned";
          badges += `<span class="badge-micro badge-intl" title="Non-NANP international number preserved">intl</span>`;
          title = `International preserved: "${m.raw}" → "${val}"`;
        } else if (field === "phone" && m.invalidCleared) {
          return `<td title="Invalid phone cleared from export: '${escapeHtml(m.raw)}'"><span class="cell-cleared">cleared (${escapeHtml(m.raw)})</span></td>`;
        } else if (m.cleaned) {
          tdClass = "cell-cleaned";
          title = `Normalized: "${m.raw}" → "${val}"`;
        }

        const valHtml = val
          ? `<span class="${isMono ? "mono" : ""}">${escapeHtml(val)}</span>`
          : `<span class="cell-cleared">—</span>`;

        return `<td class="${tdClass}"${title ? ` title="${escapeHtml(title)}"` : ""}><span class="cell-wrap">${valHtml}${badges}</span></td>`;
      };

      const mergeTag =
        mergedFrom.length > 0
          ? ` <span class="badge-micro badge-backfill" title="Merged duplicate row(s): ${mergedFrom.join(", ")}">×${mergedFrom.length + 1}</span>`
          : "";

      return (
        `<tr>` +
        `<td class="col-idx" title="${escapeHtml(rowTitle)}">${idx + 1}${mergeTag}</td>` +
        buildCell("full_name", false) +
        buildCell("email", true) +
        buildCell("phone", true) +
        buildCell("company", false) +
        buildCell("source", true) +
        `</tr>`
      );
    });

    els.cleanTableBody.innerHTML = rowsHtml.join("");
  }

  function renderRejectedTable(result, query) {
    if (!result || result.rejectedRows.length === 0) {
      els.rejectedTableBody.innerHTML =
        '<tr><td colspan="7" class="empty-state">Zero rejected rows under current filter rules.</td></tr>';
      return;
    }

    const q = (query || "").trim().toLowerCase();
    const filtered = q
      ? result.rejectedRows.filter((row) =>
          REJECTED_FIELDS.some((k) => String(row[k] || "").toLowerCase().includes(q))
        )
      : result.rejectedRows;

    if (filtered.length === 0) {
      els.rejectedTableBody.innerHTML = `<tr><td colspan="7" class="empty-state">No rejected rows match "${escapeHtml(q)}".</td></tr>`;
      return;
    }

    const rowsHtml = filtered.map((row) => {
      const reasonClass = `reason-${row.reject_reason}`;
      return (
        `<tr>` +
        `<td class="col-idx">#${escapeHtml(row.source_row)}</td>` +
        `<td><span class="reason-pill ${escapeHtml(reasonClass)}">${escapeHtml(row.reject_reason)}</span></td>` +
        `<td>${row.full_name ? escapeHtml(row.full_name) : '<span class="cell-cleared">—</span>'}</td>` +
        `<td class="mono">${row.email ? escapeHtml(row.email) : '<span class="cell-cleared">—</span>'}</td>` +
        `<td class="mono">${row.phone ? escapeHtml(row.phone) : '<span class="cell-cleared">—</span>'}</td>` +
        `<td>${row.company ? escapeHtml(row.company) : '<span class="cell-cleared">—</span>'}</td>` +
        `<td class="mono">${row.source ? escapeHtml(row.source) : '<span class="cell-cleared">—</span>'}</td>` +
        `</tr>`
      );
    });

    els.rejectedTableBody.innerHTML = rowsHtml.join("");
  }

  function renderStats(result) {
    const s = result.stats;
    els.kpiRaw.textContent = String(s.raw_rows);
    els.kpiClean.textContent = String(s.clean_rows);
    els.kpiDupes.textContent = String(s.duplicates_merged);
    els.kpiBackfilled.textContent = String(s.fields_backfilled);
    els.kpiRole.textContent = String(s.dropped_role_emails);
    els.kpiRejected.textContent = String(s.rejected_rows);
    els.kpiRejectSub.textContent = `${s.dropped_blank_rows} blank · ${s.dropped_missing_email} missing · ${s.dropped_invalid_email} invalid`;

    els.tabCountClean.textContent = String(s.clean_rows);
    els.tabCountRejected.textContent = String(s.rejected_rows);

    els.statsFootnote.innerHTML =
      `<div>` +
      `Phones: <strong>${s.phones_normalized}</strong> NANP formatted · ` +
      `<strong>${s.international_phones_preserved}</strong> intl preserved · ` +
      `<strong>${s.invalid_phones_cleared}</strong> invalid cleared` +
      `</div>` +
      `<div>` +
      `Casing fixed: <strong>${s.emails_standardized}</strong> emails · ` +
      `<strong>${s.names_standardized}</strong> names · ` +
      `<strong>${s.companies_standardized}</strong> companies` +
      `</div>`;

    els.jsonReportPre.textContent = JSON.stringify(s, null, 2);
  }

  function runPipeline() {
    hideError();
    const text = state.rawCsv || "";
    if (!text.trim()) {
      state.result = null;
      setDownloadsEnabled(false);
      renderMappingStrip(null);
      els.kpiRaw.textContent = "0";
      els.kpiClean.textContent = "0";
      els.kpiDupes.textContent = "0";
      els.kpiBackfilled.textContent = "0";
      els.kpiRole.textContent = "0";
      els.kpiRejected.textContent = "0";
      els.kpiRejectSub.textContent = "0 blank · 0 missing · 0 invalid";
      els.tabCountClean.textContent = "0";
      els.tabCountRejected.textContent = "0";
      els.cleanTableBody.innerHTML =
        '<tr><td colspan="6" class="empty-state">Drop a CSV file, paste CSV text, or load the 24-row sample above.</td></tr>';
      els.rejectedTableBody.innerHTML =
        '<tr><td colspan="7" class="empty-state">No data processed yet.</td></tr>';
      els.jsonReportPre.textContent = "{}";
      els.statsFootnote.innerHTML = "<span>Ready for local client-side processing.</span>";
      return;
    }

    try {
      const result = cleanLeadsFromCsv(text, {
        fileName: state.sourceName,
        excludeRoleEmails: els.toggleRoleEmails.checked,
        normalizeCasing: els.toggleNormalize.checked,
      });
      state.result = result;
      setDownloadsEnabled(true);
      renderMappingStrip(result);
      renderStats(result);
      renderCleanTable(result, state.searchQuery);
      renderRejectedTable(result, state.searchQuery);
    } catch (err) {
      state.result = null;
      setDownloadsEnabled(false);
      renderMappingStrip(null);
      showError(err && err.message ? err.message : "Failed to parse CSV input.");
    }
  }

  function downloadBlob(content, filename, mimeType) {
    const blob = new Blob([content], { type: mimeType });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  async function copyText(text, btn) {
    const original = btn.textContent;
    try {
      await navigator.clipboard.writeText(text);
    } catch (_err) {
      const ta = document.createElement("textarea");
      ta.value = text;
      ta.style.position = "fixed";
      ta.style.opacity = "0";
      document.body.appendChild(ta);
      ta.select();
      document.execCommand("copy");
      document.body.removeChild(ta);
    }
    btn.textContent = "Copied!";
    setTimeout(() => {
      btn.textContent = original;
    }, 1500);
  }

  function switchTab(tabName) {
    state.activeTab = tabName;
    for (const btn of els.tabBtns) {
      const active = btn.dataset.tab === tabName;
      btn.classList.toggle("active", active);
      btn.setAttribute("aria-selected", active ? "true" : "false");
    }
    for (const pane of els.tabPanes) {
      pane.classList.toggle("active", pane.dataset.pane === tabName);
    }
    const showSearch = tabName !== "json";
    els.searchInput.style.display = showSearch ? "" : "none";
    els.cleanLegend.style.display = tabName === "clean" ? "flex" : "none";
  }

  function loadFile(file) {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const text = typeof reader.result === "string" ? reader.result : "";
      state.sourceName = file.name || "uploaded_leads.csv";
      state.rawCsv = text;
      els.activeFilePill.textContent = `${state.sourceName} (${(file.size / 1024).toFixed(1)} KB)`;
      // Avoid bogging down textarea with giant multi-MB files while still processing full CSV in memory
      if (text.length <= 200000) {
        els.csvTextarea.value = text;
      } else {
        els.csvTextarea.value =
          text.slice(0, 5000) + "\n... (preview truncated; full file loaded in memory)";
      }
      updateTextareaHint();
      runPipeline();
    };
    reader.onerror = () => {
      showError("Could not read the selected file in your browser.");
    };
    reader.readAsText(file, "utf-8");
  }

  // Event listeners
  els.fileInput.addEventListener("change", (ev) => {
    const file = ev.target.files && ev.target.files[0];
    if (file) loadFile(file);
  });

  ["dragenter", "dragover"].forEach((evt) => {
    els.dropzone.addEventListener(evt, (ev) => {
      ev.preventDefault();
      ev.stopPropagation();
      els.dropzone.classList.add("drag-over");
    });
  });

  ["dragleave", "drop"].forEach((evt) => {
    els.dropzone.addEventListener(evt, (ev) => {
      ev.preventDefault();
      ev.stopPropagation();
      els.dropzone.classList.remove("drag-over");
    });
  });

  els.dropzone.addEventListener("drop", (ev) => {
    const file = ev.dataTransfer && ev.dataTransfer.files && ev.dataTransfer.files[0];
    if (file) loadFile(file);
  });

  els.csvTextarea.addEventListener("input", () => {
    updateTextareaHint();
  });

  els.btnCleanPaste.addEventListener("click", () => {
    state.sourceName = "pasted_leads.csv";
    state.rawCsv = els.csvTextarea.value;
    els.activeFilePill.textContent = "pasted_leads.csv";
    runPipeline();
  });

  els.btnLoadSample.addEventListener("click", () => {
    state.sourceName = "sample_messy_leads.csv";
    state.rawCsv = SAMPLE_CSV;
    els.csvTextarea.value = SAMPLE_CSV;
    els.activeFilePill.textContent = "sample_messy_leads.csv (24 rows built-in)";
    els.fileInput.value = "";
    updateTextareaHint();
    runPipeline();
  });

  els.btnClear.addEventListener("click", () => {
    state.sourceName = "empty.csv";
    state.rawCsv = "";
    state.searchQuery = "";
    els.csvTextarea.value = "";
    els.searchInput.value = "";
    els.fileInput.value = "";
    els.activeFilePill.textContent = "No file selected";
    updateTextareaHint();
    runPipeline();
  });

  els.toggleRoleEmails.addEventListener("change", runPipeline);
  els.toggleNormalize.addEventListener("change", runPipeline);

  els.tabBtns.forEach((btn) => {
    btn.addEventListener("click", () => switchTab(btn.dataset.tab));
  });

  els.searchInput.addEventListener("input", () => {
    state.searchQuery = els.searchInput.value;
    if (state.result) {
      renderCleanTable(state.result, state.searchQuery);
      renderRejectedTable(state.result, state.searchQuery);
    }
  });

  els.btnDlClean.addEventListener("click", () => {
    if (!state.result) return;
    const csv = toCsvString(OUTPUT_FIELDS, state.result.cleanedRows);
    downloadBlob(csv, "cleaned_leads.csv", "text/csv;charset=utf-8");
  });

  els.btnDlRejected.addEventListener("click", () => {
    if (!state.result) return;
    const csv = toCsvString(REJECTED_FIELDS, state.result.rejectedRows);
    downloadBlob(csv, "rejected_leads.csv", "text/csv;charset=utf-8");
  });

  els.btnDlReport.addEventListener("click", () => {
    if (!state.result) return;
    const json = JSON.stringify(state.result.stats, null, 2) + "\n";
    downloadBlob(json, "audit_report.json", "application/json;charset=utf-8");
  });

  els.btnCopyJson.addEventListener("click", () => {
    if (!state.result) return;
    copyText(JSON.stringify(state.result.stats, null, 2), els.btnCopyJson);
  });

  // Expose pure functions for Node verification script
  if (typeof window !== "undefined") {
    window.QuietShipCsvCleaner = {
      parseCsv,
      toCsvString,
      cleanLeadsFromCsv,
      SAMPLE_CSV,
    };
  }

  // Initialize with built-in 24-row messy sample so visitors immediately see results
  els.csvTextarea.value = SAMPLE_CSV;
  els.activeFilePill.textContent = "sample_messy_leads.csv (24 rows built-in)";
  updateTextareaHint();
  switchTab("clean");
  runPipeline();
})();
