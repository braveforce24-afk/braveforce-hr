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
      const rows = table.querySelectorAll("tbody tr");
      const hasRecords = [...rows].some(row =>
        row.children.length > 1 &&
        !/No attendance records found|Loading attendance records|Loading\.\.\./i.test(row.innerText)
      );

      if (!hasRecords) {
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

        const workbook = XLSX.utils.table_to_book(table, {
          sheet: "Attendance Report",
          raw: false
        });
        const sheet = workbook.Sheets["Attendance Report"];
        sheet["!cols"] = [
          { wch: 14 }, { wch: 24 }, { wch: 18 }, { wch: 24 },
          { wch: 16 }, { wch: 16 }, { wch: 34 }, { wch: 34 },
          { wch: 18 }, { wch: 18 }, { wch: 14 }
        ];

        const from = document.getElementById("reportFrom")?.value || "All";
        const to = document.getElementById("reportTo")?.value || "All";
        const employee = document.getElementById("reportEmployee")?.value.trim() || "AllEmployees";
        const siteSelect = document.getElementById("reportSite");
        const site = siteSelect?.selectedOptions?.[0]?.textContent || "AllSites";
        const safe = value => String(value).replace(/[^a-z0-9_-]+/gi, "-").replace(/^-|-$/g, "");
        const filename = `BRAVEFORCE_Attendance_${safe(from)}_to_${safe(to)}_${safe(employee)}_${safe(site)}.xlsx`;

        XLSX.writeFile(workbook, filename);
        if (message) {
          message.textContent = "Excel report downloaded successfully.";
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
