(() => {
  "use strict";

  function addExcelExport() {
    const report = document.getElementById("adminAttendanceReport");
    const refresh = document.getElementById("refreshAttendance");
    const table = report?.querySelector("table");
    if (!report || !refresh || !table || document.getElementById("downloadExcelReport")) return;

    const button = document.createElement("button");
    button.type = "button";
    button.id = "downloadExcelReport";
    button.className = "primary small-btn";
    button.textContent = "↓ Download Excel";
    button.style.marginLeft = "8px";
    refresh.insertAdjacentElement("afterend", button);

    button.addEventListener("click", async () => {
      const message = document.getElementById("reportMessage");
      const tableRows = [...table.querySelectorAll("tr")];
      const bodyRows = tableRows.slice(1).filter(row =>
        row.children.length > 1 &&
        !/No attendance records found|Loading attendance records|Loading\.\.\./i.test(row.innerText)
      );

      if (!bodyRows.length) {
        if (message) {
          message.textContent = "There are no attendance records to export.";
          message.style.color = "#b42318";
        }
        return;
      }

      button.disabled = true;
      button.textContent = "Preparing Excel...";

      try {
        if (!window.XLSX) {
          await new Promise((resolve, reject) => {
            const script = document.createElement("script");
            script.src = "https://cdn.jsdelivr.net/npm/xlsx@0.18.5/dist/xlsx.full.min.js";
            script.onload = resolve;
            script.onerror = () => reject(new Error("Excel library could not load. Check your internet connection and try again."));
            document.head.appendChild(script);
          });
        }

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

        const worksheet = XLSX.utils.aoa_to_sheet(rows);
        worksheet["!cols"] = [
          { wch: 26 }, { wch: 24 }, { wch: 18 }, { wch: 24 },
          { wch: 16 }, { wch: 16 }, { wch: 34 }, { wch: 34 },
          { wch: 18 }, { wch: 18 }, { wch: 14 }
        ];
        worksheet["!merges"] = [
          { s: { r: 0, c: 0 }, e: { r: 0, c: 10 } },
          { s: { r: 1, c: 0 }, e: { r: 1, c: 10 } }
        ];
        worksheet["!freeze"] = { xSplit: 0, ySplit: 9 };
        worksheet["!autofilter"] = {
          ref: `A9:K${rows.length}`
        };

        const workbook = XLSX.utils.book_new();
        XLSX.utils.book_append_sheet(workbook, worksheet, "Attendance Report");

        const safe = value => String(value).replace(/[^a-z0-9_-]+/gi, "-").replace(/^-|-$/g, "");
        const filename = `BRAVEFORCE_Attendance_Report_${safe(from)}_to_${safe(to)}.xlsx`;
        XLSX.writeFile(workbook, filename);

        if (message) {
          message.textContent = `Professional Excel report downloaded. Total records: ${bodyRows.length}.`;
          message.style.color = "#16845b";
        }
      } catch (error) {
        if (message) {
          message.textContent = error.message || "Excel export failed.";
          message.style.color = "#b42318";
        }
      } finally {
        button.disabled = false;
        button.textContent = "↓ Download Excel";
      }
    });
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", addExcelExport);
  } else {
    addExcelExport();
  }
})();
