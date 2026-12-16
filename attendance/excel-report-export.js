
(() => {
  "use strict";

  async function loadExcelLibrary() {
    if (window.XLSX) return;

    await new Promise((resolve, reject) => {
      const script = document.createElement("script");
      script.src = "https://cdn.jsdelivr.net/npm/xlsx@0.18.5/dist/xlsx.full.min.js";
      script.onload = resolve;
      script.onerror = () => reject(
        new Error("Excel library could not load. Check your internet connection.")
      );
      document.head.appendChild(script);
    });
  }

  function showMessage(id, message, color) {
    const element = document.getElementById(id);
    if (element) {
      element.textContent = message;
      element.style.color = color;
    }
  }

  function makeButton(id, text, reference) {
    if (document.getElementById(id) || !reference) return null;

    const button = document.createElement("button");
    button.type = "button";
    button.id = id;
    button.className = "primary small-btn";
    button.textContent = text;
    button.style.marginLeft = "8px";

    reference.insertAdjacentElement("afterend", button);
    return button;
  }

  function safeName(value) {
    return String(value || "All")
      .replace(/[^a-z0-9_-]+/gi, "-")
      .replace(/^-|-$/g, "");
  }

  function downloadWorkbook(rows, sheetName, filename, columns) {
    const worksheet = XLSX.utils.aoa_to_sheet(rows);
    worksheet["!cols"] = columns.map(width => ({ wch: width }));

    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, worksheet, sheetName);
    XLSX.writeFile(workbook, filename);
  }

  async function exportAttendance(button) {
    const table = document
      .getElementById("adminAttendanceReport")
      ?.querySelector("table");

    if (!table) {
      showMessage("reportMessage", "Attendance report table not found.", "#b42318");
      return;
    }

    const bodyRows = [...table.querySelectorAll("tr")].slice(1).filter(row =>
      row.children.length > 1 &&
      !/No attendance records found|Loading attendance records|Loading\.\.\./i.test(row.innerText)
    );

    if (!bodyRows.length) {
      showMessage("reportMessage", "There are no attendance records to export.", "#b42318");
      return;
    }

    button.disabled = true;
    button.textContent = "Preparing Excel...";

    try {
      await loadExcelLibrary();

      const from = document.getElementById("reportFrom")?.value || "All dates";
      const to = document.getElementById("reportTo")?.value || "All dates";
      const employee = document.getElementById("reportEmployee")?.value.trim() || "All employees";
      const siteSelect = document.getElementById("reportSite");
      const site = siteSelect?.selectedOptions?.[0]?.textContent || "All work sites";

      const generated = new Intl.DateTimeFormat("en-IN", {
        timeZone: "Asia/Kolkata",
        dateStyle: "long",
        timeStyle: "short"
      }).format(new Date());

      const tableData = XLSX.utils.sheet_to_json(
        XLSX.utils.table_to_sheet(table),
        { header: 1, defval: "" }
      );

      const rows = [
        ["BRAVEFORCE HR SOLUTIONS PRIVATE LIMITED"],
        ["ATTENDANCE REPORT"],
        ["Report generated (IST)", generated],
        ["From date", from, "To date", to],
        ["Employee filter", employee],
        ["Work site", site],
        ["Total attendance records", bodyRows.length],
        [],
        ...tableData
      ];

      downloadWorkbook(
        rows,
        "Attendance Report",
        `BRAVEFORCE_Attendance_Report_${safeName(from)}_to_${safeName(to)}.xlsx`,
        [26, 24, 18, 24, 16, 16, 34, 34, 18, 18, 14]
      );

      showMessage(
        "reportMessage",
        `Excel report downloaded. Total records: ${bodyRows.length}.`,
        "#16845b"
      );
    } catch (error) {
      showMessage("reportMessage", error.message || "Excel export failed.", "#b42318");
    } finally {
      button.disabled = false;
      button.textContent = "↓ Download Excel";
    }
  }

  function getLeaveRows() {
    const container = document.getElementById("leaveRows");
    if (!container) return [];

    const table = container.querySelector("table");

    if (table) {
      return XLSX.utils.sheet_to_json(
        XLSX.utils.table_to_sheet(table),
        { header: 1, defval: "" }
      );
    }

    const cards = [...container.querySelectorAll(".card")];

    return cards.map(card => {
      const details = {};

      card.querySelectorAll("p").forEach(p => {
        const text = p.innerText.trim();
        const separator = text.indexOf(":");

        if (separator > -1) {
          const key = text.slice(0, separator).trim();
          const value = text.slice(separator + 1).trim();
          details[key] = value;
        }
      });

      return {
        Employee: details.Employee || details["Employee Name"] || "",
        Site: details.Site || details["Work Site"] || "",
        "Leave Type": details["Leave Type"] || "",
        "Start Date": details["Start Date"] || details.From || "",
        "End Date": details["End Date"] || details.To || "",
        Reason: details.Reason || "",
        Status: details.Status || "",
        "Full Details": card.innerText.trim()
      };
    }).filter(row => row["Full Details"]);
  }

  async function exportLeave(button) {
    button.disabled = true;
    button.textContent = "Preparing Excel...";

    try {
      await loadExcelLibrary();

      const data = getLeaveRows();

      if (!data.length) {
        showMessage("leaveExportMessage", "No leave records available to export.", "#b42318");
        return;
      }

      const from = document.getElementById("leaveFilterFrom")?.value || "All";
      const to = document.getElementById("leaveFilterTo")?.value || "All";

      const generated = new Intl.DateTimeFormat("en-IN", {
        timeZone: "Asia/Kolkata",
        dateStyle: "long",
        timeStyle: "short"
      }).format(new Date());

      const rows = [
        ["BRAVEFORCE HR SOLUTIONS PRIVATE LIMITED"],
        ["LEAVE MANAGEMENT REPORT"],
        ["Report generated (IST)", generated],
        ["From date", from, "To date", to],
        ["Total leave records", data.length],
        [],
        ...(
          Array.isArray(data[0])
            ? data
            : [
                Object.keys(data[0]),
                ...data.map(item => Object.values(item))
              ]
        )
      ];

      downloadWorkbook(
        rows,
        "Leave Report",
        `BRAVEFORCE_Leave_Report_${safeName(from)}_to_${safeName(to)}.xlsx`,
        [24, 24, 22, 18, 18, 30, 18, 40]
      );

      showMessage(
        "leaveExportMessage",
        `Leave Excel downloaded. Total records: ${data.length}.`,
        "#16845b"
      );
    } catch (error) {
      showMessage("leaveExportMessage", error.message || "Leave Excel export failed.", "#b42318");
    } finally {
      button.disabled = false;
      button.textContent = "↓ Download Leave Excel";
    }
  }

  function addExportButtons() {
    const attendanceRefresh = document.getElementById("refreshAttendance");
    const attendanceButton = makeButton(
      "downloadExcelReport",
      "↓ Download Excel",
      attendanceRefresh
    );

    if (attendanceButton) {
      attendanceButton.addEventListener("click", () => exportAttendance(attendanceButton));
    }

    const leaveRefresh = document.getElementById("refreshLeave");
    const leaveButton = makeButton(
      "downloadLeaveExcel",
      "↓ Download Leave Excel",
      leaveRefresh
    );

    if (leaveButton) {
      leaveButton.addEventListener("click", () => exportLeave(leaveButton));
    }
  }

  function start() {
    addExportButtons();

    const observer = new MutationObserver(addExportButtons);
    observer.observe(document.body, {
      childList: true,
      subtree: true
    });
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", start);
  } else {
    start();
  }
})();
