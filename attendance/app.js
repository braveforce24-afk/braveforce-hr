
(() => {
  const $ = (id) => document.getElementById(id);

  const url = window.BRAVEFORCE_SUPABASE_URL;
  const key = window.BRAVEFORCE_SUPABASE_ANON_KEY;
  const ready = url && key && !/PASTE_|YOUR_/i.test(url + key);

  const client =
    ready && window.supabase
      ? window.supabase.createClient(url, key)
      : null;

  const IST = "Asia/Kolkata";
  const SIGNED_URL_SECONDS = 3600;

  function formatDate(value) {
    if (!value) return "—";
    return new Intl.DateTimeFormat("en-IN", {
      timeZone: IST,
      day: "2-digit",
      month: "2-digit",
      year: "numeric",
    }).format(new Date(value));
  }

  function formatTime(value) {
    if (!value) return "—";
    return new Intl.DateTimeFormat("en-IN", {
      timeZone: IST,
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hour12: true,
    }).format(new Date(value));
  }

  function getISTDayRange() {
    const parts = new Intl.DateTimeFormat("en-GB", {
      timeZone: IST,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).formatToParts(new Date());

    const values = {};
    parts.forEach((p) => {
      if (p.type !== "literal") values[p.type] = Number(p.value);
    });

    const start =
      Date.UTC(values.year, values.month - 1, values.day) - 19800000;

    return {
      start: new Date(start).toISOString(),
      end: new Date(start + 86400000).toISOString(),
    };
  }

  function istDateBoundary(dateText, endOfDay = false) {
    if (!dateText) return null;

    const [year, month, day] = dateText.split("-").map(Number);

    const utc =
      Date.UTC(year, month - 1, day) -
      19800000 +
      (endOfDay ? 86400000 : 0);

    return new Date(utc).toISOString();
  }

  function todayISTInput() {
    const parts = new Intl.DateTimeFormat("en-CA", {
      timeZone: IST,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).formatToParts(new Date());

    const v = {};
    parts.forEach((p) => {
      if (p.type !== "literal") v[p.type] = p.value;
    });

    return `${v.year}-${v.month}-${v.day}`;
  }

  let currentUser = null;
  let profile = null;
  let sitesCache = [];
  let employeeCache = [];
  let editingEmployeeId = null;
  let cameraStream = null;
  let capturedSelfie = null;
  let rosterEmployeesCache = [];
  let rosterRecordsCache = [];
  let editingRosterId = null;

  const roleNames = {
    admin: "Admin",
    hr: "HR",
    supervisor: "Supervisor",
    employee: "Employee",
  };

  const msg = (id, text, error = false) => {
    const el = $(id);
    if (el) {
      el.textContent = text;
      el.style.color = error ? "#b42318" : "#16845b";
    }
  };

  const show = (id, yes) => {
    const el = $(id);
    if (el) el.classList.toggle("hidden", !yes);
  };

  const esc = (s) =>
    String(s ?? "").replace(/[&<>"']/g, (c) => ({
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#39;",
    }[c]));

  const canManage = () =>
    ["admin", "hr"].includes(profile?.role);

  const canCreateStaff = () =>
    profile?.role === "admin" && profile?.active === true;

  const canManageRoster = () =>
    ["admin", "hr", "supervisor"].includes(profile?.role);

  function stopCamera() {
    if (cameraStream) {
      cameraStream.getTracks().forEach((track) => track.stop());
      cameraStream = null;
    }

    const video = $("cameraPreview");
    if (video) video.srcObject = null;
  }

  async function startCamera() {
    try {
      if (!navigator.mediaDevices?.getUserMedia) {
        throw new Error(
          "Camera is not available. Please open this website using HTTPS in Chrome."
        );
      }

      stopCamera();
      capturedSelfie = null;

      $("selfiePreview").style.display = "none";
      $("cameraPreview").style.display = "block";
      $("retakeSelfieBtn").style.display = "none";
      $("captureSelfieBtn").disabled = true;

      msg("cameraMessage", "Opening front camera...");

      cameraStream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: "user",
          width: { ideal: 1280 },
          height: { ideal: 720 },
        },
        audio: false,
      });

      const video = $("cameraPreview");
      video.srcObject = cameraStream;
      await video.play();

      $("captureSelfieBtn").disabled = false;
      msg("cameraMessage", "Camera is ready. Please capture your selfie.");
    } catch (error) {
      stopCamera();
      msg(
        "cameraMessage",
        error.message || "Unable to open camera. Please allow camera permission.",
        true
      );
    }
  }

  async function captureSelfie() {
    try {
      const video = $("cameraPreview");
      const canvas = $("selfieCanvas");

      if (!cameraStream || !video.videoWidth) {
        throw new Error("Please open the camera first.");
      }

      canvas.width = video.videoWidth;
      canvas.height = video.videoHeight;

      const context = canvas.getContext("2d");
      context.translate(canvas.width, 0);
      context.scale(-1, 1);
      context.drawImage(video, 0, 0, canvas.width, canvas.height);

      const blob = await new Promise((resolve, reject) => {
        canvas.toBlob(
          (result) =>
            result
              ? resolve(result)
              : reject(new Error("Could not capture selfie.")),
          "image/jpeg",
          0.85
        );
      });

      if (blob.size > 8 * 1024 * 1024) {
        throw new Error("Captured selfie is too large. Please try again.");
      }

      capturedSelfie = new File(
        [blob],
        `selfie-${Date.now()}.jpg`,
        { type: "image/jpeg" }
      );

      $("selfiePreview").src = URL.createObjectURL(blob);
      $("selfiePreview").style.display = "block";
      $("cameraPreview").style.display = "none";
      $("captureSelfieBtn").disabled = true;
      $("retakeSelfieBtn").style.display = "inline-block";

      stopCamera();

      msg("cameraMessage", "Selfie captured successfully.");
    } catch (error) {
      msg("cameraMessage", error.message, true);
    }
  }

  function setView(name) {
  document.querySelectorAll(".view").forEach((v) =>
    v.classList.add("hidden")
  );

  $("view-" + name)?.classList.remove("hidden");

  document.querySelectorAll(".nav-item[data-view]").forEach((b) =>
    b.classList.toggle("active", b.dataset.view === name)
  );

  const labels = {
    overview: "Overview",
    employees: "Employee management",
    sites: "Work sites",
    attendance: "Attendance",
    roster: "Duty Roster",
    leave: "Leave Management",
  };

  $("pageTitle").textContent = labels[name] || "Overview";
  $("sidebar").classList.remove("open");

  if (name !== "attendance") stopCamera();

  if (name === "employees") loadEmployees();
  if (name === "sites") loadSites();
  if (name === "attendance") loadAttendance();
  if (name === "roster") loadRoster();
  if (name === "leave") loadLeave();
}
  

  document.querySelectorAll(".nav-item[data-view]").forEach((b) =>
    b.addEventListener("click", () => setView(b.dataset.view))
  );

  document.querySelectorAll("[data-goto]").forEach((b) =>
    b.addEventListener("click", () => setView(b.dataset.goto))
  );

  $("menuBtn").addEventListener("click", () =>
    $("sidebar").classList.toggle("open")
  );

  if (!client) {
    msg(
      "loginMessage",
      "Supabase configuration or library is unavailable.",
      true
    );
    return;
  }
async function loadLeave() {
  show("leaveRequestCard", profile?.role === "employee");

  const box = $("leaveRows");
  if (!box) return;

  box.innerHTML = '<p class="muted">Loading leave requests...</p>';

  try {
    let { data: requests, error } = await client
  .from("leave_requests")
  .select("id,employee_id,site_id,leave_type,start_date,end_date,reason,status,created_at")
  .order("created_at", { ascending: false });

if (error) throw error;

const filterFrom = $("leaveFilterFrom")?.value || "";
const filterTo = $("leaveFilterTo")?.value || "";

console.log("Leave filters:", filterFrom, filterTo);
requests = (requests || []).filter(r => {
  const afterFrom = !filterFrom || r.end_date >= filterFrom;
  const beforeTo = !filterTo || r.start_date <= filterTo;
  return afterFrom && beforeTo;
});

    if (error) throw error;

    if (!requests || requests.length === 0) {
      box.innerHTML = '<p class="muted">No leave requests found.</p>';
      return;
    }

    const employeeIds = [...new Set(requests.map(r => r.employee_id))];
    const siteIds = [...new Set(requests.map(r => r.site_id))];

    const [{ data: employees }, { data: sites }] = await Promise.all([
      client.from("profiles")
        .select("id,full_name,employee_code")
        .in("id", employeeIds),
      client.from("sites")
        .select("id,name")
        .in("id", siteIds)
    ]);

    const employeeMap = Object.fromEntries(
      (employees || []).map(e => [e.id, e])
    );

    const siteMap = Object.fromEntries(
      (sites || []).map(s => [s.id, s.name])
    );

    const canReview = ["admin", "hr", "supervisor"].includes(profile?.role);

    box.innerHTML = requests.map(r => {
      const employee = employeeMap[r.employee_id] || {};
      const employeeName = employee.full_name || employee.employee_code || "Employee";
      const siteName = siteMap[r.site_id] || "—";
const status = String(r.status || "pending").toLowerCase();

const statusColor = status === "approved"
  ? "#15803d"
  : status === "rejected"
  ? "#dc2626"
  : "#d97706";
      const actions = canReview && status === "pending"
        ? `<button type="button" class="secondary small-btn" data-leave-action="approved" data-id="${esc(r.id)}">Approve</button>
           <button type="button" class="secondary small-btn" data-leave-action="rejected" data-id="${esc(r.id)}">Reject</button>`
        : "";

      return `
        <div class="card" style="margin-bottom:12px;">
          <h3>${esc(employeeName)}</h3>
<p><b>Employee ID:</b> ${esc(employee.employee_code || "—")}</p>
          <p><b>Site:</b> ${esc(siteName)}</p>
          <p><b>Leave:</b> ${esc(r.leave_type)}</p>
          <p><b>From:</b> ${esc(r.start_date)} <b>To:</b> ${esc(r.end_date)}</p>
          <p><b>Reason:</b> ${esc(r.reason || "—")}</p>
          <p><b>Status:</b>
  <span style="display:inline-block;padding:5px 12px;border-radius:20px;background:${statusColor};color:${statusColor};font-weight:700;font-size:12px;">
    ${esc(status.toUpperCase())}
  </span>
</p>
          ${actions}
        </div>
      `;
    }).join("");

} catch (error) {
    box.textContent = "Leave Error: " + (error.message || error);
    console.error("Leave loading error:", error);
}
}

$("leaveForm")?.addEventListener("submit", async (event) => {
  event.preventDefault();

  if (profile?.role !== "employee") {
    alert("Only employees can submit leave requests.");
    return;
  }

  const leaveType = $("leaveType").value;
  const startDate = $("leaveStartDate").value;
  const endDate = $("leaveEndDate").value;
  const reason = $("leaveReason").value.trim();

  if (!profile.site_id) {
    alert("Your work site is not assigned. Contact Admin.");
    return;
  }

  if (!startDate || !endDate || endDate < startDate) {
    alert("Please select valid leave dates.");
    return;
  }

  if (!reason) {
    alert("Please enter leave reason.");
    return;
  }

  try {
    const { error } = await client.from("leave_requests").insert({
      employee_id: currentUser.id,
      site_id: profile.site_id,
      leave_type: leaveType,
      start_date: startDate,
      end_date: endDate,
      reason: reason,
      status: "pending"
    });

    if (error) throw error;

    $("leaveForm").reset();
    alert("Leave request submitted successfully.");
    await loadLeave();

  } catch (error) {
    alert("Leave request failed: " + error.message);
    console.error(error);
  }
});

$("refreshLeave")?.addEventListener("click", loadLeave);

$("applyLeaveFilter")?.addEventListener("click", loadLeave);

$("clearLeaveFilter")?.addEventListener("click", async () => {
  if ($("leaveFilterFrom")) $("leaveFilterFrom").value = "";
  if ($("leaveFilterTo")) $("leaveFilterTo").value = "";
  await loadLeave();
});
$("leaveRows")?.addEventListener("click", async (event) => {
  const button = event.target.closest("[data-leave-action]");
  if (!button) return;

  const newStatus = button.dataset.leaveAction;
  const requestId = button.dataset.id;

  if (!["approved", "rejected"].includes(newStatus)) return;

  if (!confirm("Are you sure you want to " + newStatus + " this leave request?")) {
    return;
  }

  try {
    const { error } = await client
      .from("leave_requests")
      .update({
        status: newStatus,
        reviewed_by: currentUser.id,
        reviewed_at: new Date().toISOString()
      })
      .eq("id", requestId);

    if (error) throw error;

    alert("Leave request " + newStatus + " successfully.");
    await loadLeave();

  } catch (error) {
    alert("Could not update leave request: " + error.message);
    console.error(error);
  }
});
  async function loadProfile() {
    const {
      data: { user },
      error: userError,
    } = await client.auth.getUser();

    if (userError) throw userError;

    currentUser = user;
    if (!user) return;

    const { data, error } = await client
      .from("profiles")
      .select("id,employee_code,full_name,phone,role,site_id,active")
      .eq("id", user.id)
      .single();

    if (error) throw error;

    profile = data;

    if (!profile.active) {
      throw new Error("Your account is inactive. Contact Admin.");
    }

    show("loginPanel", false);
    show("appPanel", true);

    const displayName =
      profile.full_name || profile.employee_code || "User";

    $("userName").textContent = displayName;
    $("welcomeName").textContent = displayName.split(" ")[0];
    $("userRole").textContent =
      roleNames[profile.role] || profile.role;
    $("avatar").textContent = displayName.charAt(0).toUpperCase();
    $("statRole").textContent =
      roleNames[profile.role] || profile.role;

    $("profileCode").textContent = profile.employee_code || "—";
    $("profilePhone").textContent = profile.phone || "—";

    $("todayLabel").textContent = new Date().toLocaleDateString(
      "en-IN",
      {
        weekday: "short",
        day: "numeric",
        month: "short",
        year: "numeric",
        timeZone: IST,
      }
    );

    show("navEmployees", canManage());
    show("navSites", canManage());
    show("quickAddEmployee", canCreateStaff());
    show("quickAddSite", canManage());
    show("showAddEmployee", canCreateStaff());
    show("employeeFormCard", false);
    show("siteManagerCard", canManage());
    show("employeeAttendanceCard", profile.role === "employee");
    show("adminAttendanceReport", canManage());

    show("rosterManagerCard", canManageRoster());

    await loadSites();
    await loadOverview();
    await loadAttendance();
    await loadLeave();
    const rosterDate = $("rosterDate");
    if (rosterDate) rosterDate.value = todayISTInput();

    const rosterFilterDate = $("rosterFilterDate");
    if (rosterFilterDate) rosterFilterDate.value = "";
  }

  async function loadSites() {
    const { data, error } = await client
      .from("sites")
      .select("id,name,address,active")
      .eq("active", true)
      .order("name");

    if (error) throw error;

    sitesCache = data || [];

loadEmployeeSiteFilter();
    const availableSites =
      profile?.role === "supervisor"
        ? sitesCache.filter((s) => s.id === profile.site_id)
        : sitesCache;

    const options =
      '<option value="">Select work site</option>' +
      availableSites
        .map(
          (s) =>
            `<option value="${esc(s.id)}">${esc(s.name)}</option>`
        )
        .join("");

    $("siteSelect").innerHTML = options;
    $("staffSite").innerHTML = options;

    if (profile?.site_id) {
      $("siteSelect").value = profile.site_id;
      $("staffSite").value = profile.site_id;
    }

    const reportSite = $("reportSite");

    if (reportSite) {
      const previous = reportSite.value;

      reportSite.innerHTML =
        '<option value="">All work sites</option>' +
        sitesCache
          .map(
            (s) =>
              `<option value="${esc(s.id)}">${esc(s.name)}</option>`
          )
          .join("");

      reportSite.value = previous;
    }

    const rosterSite = $("rosterSite");

    if (rosterSite) {
      const previous = rosterSite.value;

      rosterSite.innerHTML =
        '<option value="">Select work site</option>' +
        availableSites
          .map(
            (s) =>
              `<option value="${esc(s.id)}">${esc(s.name)}</option>`
          )
          .join("");

      rosterSite.value =
        previous && availableSites.some((s) => s.id === previous)
          ? previous
          : profile?.site_id || "";
    }

    $("profileSite").textContent =
      sitesCache.find((s) => s.id === profile?.site_id)?.name ||
      "Not assigned";

    $("siteRows").innerHTML = sitesCache
      .map(
        (s) => `
        <tr>
          <td>${esc(s.name)}</td>
          <td>${esc(s.address || "—")}</td>
          <td><span class="status-pill">Active</span></td>
        </tr>
      `
      )
      .join("") ||
      '<tr><td colspan="3" class="table-empty">No active sites found.</td></tr>';

    $("statSites").textContent = String(sitesCache.length);
  }

  async function loadOverview() {
    const { count, error } = await client
      .from("profiles")
      .select("id", { count: "exact", head: true })
      .eq("active", true);

    $("statEmployees").textContent =
      error ? "—" : String(count ?? 0);

    const range = getISTDayRange();

    const {
      count: presentCount,
      error: attendanceError,
    } = await client
      .from("attendance")
      .select("id", { count: "exact", head: true })
      .gte("check_in", range.start)
      .lt("check_in", range.end);

    $("statPresent").textContent =
      attendanceError ? "—" : String(presentCount ?? 0);
  }

  async function loadEmployees() {
    if (!canManage()) return;

    const { data, error } = await client
      .from("profiles")
      .select("id,full_name,employee_code,phone,role,site_id,active")
      .order("full_name")
      .limit(300);

    if (error) {
      $("employeeRows").innerHTML =
        `<tr><td colspan="7">${esc(error.message)}</td></tr>`;
      return;
    }

    employeeCache = data || [];
    $("employeeRows").innerHTML = employeeCache.map((p) => {
      const siteName = sitesCache.find((site) => site.id === p.site_id)?.name || "—";
      const adminActions = profile?.role === "admin" ? `
        <button type="button" class="secondary small-btn" data-employee-edit="${esc(p.id)}">Edit</button>
        ${p.id !== currentUser?.id ? `<button type="button" class="${p.active ? "secondary" : "primary"} small-btn" data-employee-toggle="${esc(p.id)}">${p.active ? "Deactivate" : "Activate"}</button>` : ""}
      ` : "";
      const siteControl = p.role === "supervisor" && profile?.role === "admin" ? `
        <select class="supervisor-site-select" data-supervisor-id="${esc(p.id)}">
          <option value="">Not assigned</option>
          ${sitesCache.map((site) => `<option value="${esc(site.id)}" ${site.id === p.site_id ? "selected" : ""}>${esc(site.name)}</option>`).join("")}
        </select>
        <button type="button" class="secondary small-btn" data-save-supervisor-site="${esc(p.id)}">Save Site</button>
      ` : esc(siteName);
      return `
                <tr data-site="${esc(p.site_id || "")}">
          <td data-label="Name">${esc(p.full_name)}</td>
          <td data-label="Employee ID">${esc(p.employee_code)}</td>
          <td data-label="Mobile">${esc(p.phone || "—")}</td>
          <td data-label="Role">${esc(roleNames[p.role] || p.role)}</td>
          <td data-label="Work Site">${siteControl}</td>
          <td data-label="Status"><span class="status-pill ${p.active ? "" : "status-off"}">${p.active ? "Active" : "Inactive"}</span></td>
          <td data-label="Actions">${adminActions}</td>
        </tr>`;
    }).join("") || '<tr><td colspan="7" class="table-empty">No staff profiles found.</td></tr>'; 
filterEmployees();
  }

  function closeEmployeeEdit() {
    editingEmployeeId = null;
    $("employeeEditForm")?.reset();
    show("employeeEditCard", false);
  }

  function openEmployeeEdit(id) {
    if (profile?.role !== "admin") return;
    const employee = employeeCache.find((item) => item.id === id);
    if (!employee) return;
    editingEmployeeId = id;
    $("editEmployeeId").value = employee.id;
    $("editEmployeeName").value = employee.full_name || "";
    $("editEmployeePhone").value = employee.phone || "";
$("editEmployeeJoiningDate").value = employee.joining_date || "";
    if (employee.role === "admin") {
      $("editEmployeeRole").innerHTML = '<option value="admin">Admin</option><option value="employee">Employee</option><option value="supervisor">Supervisor</option><option value="hr">HR</option>';
    } else {
      $("editEmployeeRole").innerHTML = '<option value="employee">Employee</option><option value="supervisor">Supervisor</option><option value="hr">HR</option>';
    }
    $("editEmployeeRole").value = employee.role || "employee";
    $("editEmployeeSite").innerHTML = '<option value="">No site assigned</option>' +
      sitesCache.map((site) => `<option value="${esc(site.id)}">${esc(site.name)}</option>`).join("");
    $("editEmployeeSite").value = employee.site_id || "";
    show("employeeEditCard", true);
    $("employeeEditCard").scrollIntoView({ behavior: "smooth", block: "start" });
  }

  async function toggleEmployeeActive(id) {
    if (profile?.role !== "admin") {
      msg("employeeMessage", "Only Admin can change staff status.", true);
      return;
    }
    if (id === currentUser?.id) {
      msg("employeeMessage", "You cannot deactivate your own Admin account.", true);
      return;
    }
    const employee = employeeCache.find((item) => item.id === id);
    if (!employee) return;
    const nextActive = !employee.active;
    const confirmText = nextActive ? "Activate this staff account?" : "Deactivate this staff account?";
    if (!window.confirm(confirmText)) return;
    try {
      const { error } = await client.from("profiles").update({ active: nextActive }).eq("id", id);
      if (error) throw error;
      msg("employeeMessage", nextActive ? "Staff account activated." : "Staff account deactivated.");
      await loadEmployees();
      await loadOverview();
    } catch (error) {
      msg("employeeMessage", error.message || "Could not update staff status. Check Admin profile update permission.", true);
    }
  }

  $("employeeRows").addEventListener("click", async (event) => {
    const button = event.target.closest("button");
    if (!button) return;
    if (button.dataset.employeeEdit) {
      openEmployeeEdit(button.dataset.employeeEdit);
      return;
    }
    if (button.dataset.employeeToggle) {
      await toggleEmployeeActive(button.dataset.employeeToggle);
      return;
    }
    if (!button.dataset.saveSupervisorSite) return;
    if (profile?.role !== "admin") {
      msg("employeeMessage", "Only Admin can assign a Supervisor work site.", true);
      return;
    }
    const supervisorId = button.dataset.saveSupervisorSite;
    const select = $("employeeRows").querySelector(`[data-supervisor-id="${CSS.escape(supervisorId)}"]`);
    if (!select) return;
    button.disabled = true;
    try {
      const { error } = await client.from("profiles").update({ site_id: select.value || null }).eq("id", supervisorId).eq("role", "supervisor");
      if (error) throw error;
      msg("employeeMessage", "Supervisor work site updated successfully.");
      await loadEmployees();
    } catch (error) {
      msg("employeeMessage", error.message || "Could not update Supervisor site. Check the Admin profile update permission.", true);
    } finally {
      button.disabled = false;
    }
  });

  $("employeeEditForm")?.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (profile?.role !== "admin" || !editingEmployeeId) {
      msg("employeeMessage", "Only Admin can edit staff profiles.", true);
      return;
    }
    const button = $("saveEmployeeEditBtn");
    button.disabled = true;
    button.textContent = "Saving...";
    try {
      const updates = {
  full_name: $("editEmployeeName").value.trim(),
  phone: $("editEmployeePhone").value.trim(),
  joining_date: $("editEmployeeJoiningDate").value || null,
  role: $("editEmployeeRole").value,
  site_id: $("editEmployeeSite").value || null,
};
      if (!updates.full_name || !updates.phone) throw new Error("Name and mobile number are required.");
      const { error } = await client.from("profiles").update(updates).eq("id", editingEmployeeId);
      if (error) throw error;
      closeEmployeeEdit();
      msg("employeeMessage", "Staff profile updated successfully.");
      await loadEmployees();
      await loadSites();
      await loadOverview();
    } catch (error) {
      msg("employeeMessage", error.message || "Could not update staff profile. Check Admin profile update permission.", true);
    } finally {
      button.disabled = false;
      button.textContent = "Save changes";
    }
  });

  $("cancelEmployeeEditBtn")?.addEventListener("click", closeEmployeeEdit);

  function gpsCell(lat, lng, accuracy) {
    if (lat == null || lng == null) return "—";

    const mapUrl =
      `https://www.google.com/maps?q=${encodeURIComponent(`${lat},${lng}`)}`;

    const acc =
      accuracy == null ? "" : ` (±${Math.round(accuracy)}m)`;

    return `
      <a class="gps-link" href="${mapUrl}" target="_blank" rel="noopener">
        View map
      </a>
      <small>
        ${esc(Number(lat).toFixed(6))},
        ${esc(Number(lng).toFixed(6))}${esc(acc)}
      </small>
    `;
  }

  async function signedSelfieLink(path, label) {
    if (!path) return "—";

    const { data, error } = await client.storage
      .from("attendance-selfies")
      .createSignedUrl(path, SIGNED_URL_SECONDS);

    if (error || !data?.signedUrl) {
      return '<span title="Could not create secure photo link">Unavailable</span>';
    }

    return `
      <a class="selfie-link" href="${esc(data.signedUrl)}"
        target="_blank" rel="noopener">${label}</a>
    `;
  }

  async function loadAttendance() {
    const rows = $("attendanceRows");
    if (!rows) return;

    rows.innerHTML =
      '<tr><td colspan="11">Loading attendance records...</td></tr>';

    if (canManage()) {
      msg("reportMessage", "Loading report...");
    }

    try {
      let query = client
        .from("attendance")
        .select(
          "id,employee_id,site_id,check_in,check_out,check_in_lat,check_in_lng,check_out_lat,check_out_lng,gps_accuracy,check_in_selfie,check_out_selfie,status,profiles(full_name,employee_code),sites(name)"
        )
        .order("check_in", { ascending: false })
        .limit(500);

      if (!canManage()) {
        query = query.eq("employee_id", currentUser.id);
      }

      if (canManage()) {
        const from = $("reportFrom")?.value;
        const to = $("reportTo")?.value;
        const siteId = $("reportSite")?.value;

        if (from) {
          query = query.gte("check_in", istDateBoundary(from));
        }

        if (to) {
          query = query.lt("check_in", istDateBoundary(to, true));
        }

        if (siteId) query = query.eq("site_id", siteId);
      }

      const { data, error } = await query;
      if (error) throw error;

      let records = data || [];

      if (canManage()) {
        const search = (
          $("reportEmployee")?.value || ""
        ).trim().toLowerCase();

        if (search) {
          records = records.filter(
            (r) =>
              String(r.profiles?.full_name || "")
                .toLowerCase()
                .includes(search) ||
              String(r.profiles?.employee_code || "")
                .toLowerCase()
                .includes(search)
          );
        }
      }

      const htmlRows = await Promise.all(
        records.map(async (r) => {
          const inPhoto = await signedSelfieLink(
            r.check_in_selfie,
            "View Selfie"
          );

          const outPhoto = await signedSelfieLink(
            r.check_out_selfie,
            "View Selfie"
          );

          return `
            <tr>
              <td>${formatDate(r.check_in)}</td>
              <td>${esc(r.profiles?.full_name || "—")}</td>
              <td>${esc(r.profiles?.employee_code || "—")}</td>
              <td>${esc(r.sites?.name || "—")}</td>
              <td>${formatTime(r.check_in)}</td>
              <td>${formatTime(r.check_out)}</td>
              <td>${gpsCell(r.check_in_lat, r.check_in_lng, r.gps_accuracy)}</td>
              <td>${gpsCell(r.check_out_lat, r.check_out_lng, null)}</td>
              <td>${inPhoto}</td>
              <td>${outPhoto}</td>
              <td>${esc(r.status || "present")}</td>
            </tr>
          `;
        })
      );

      rows.innerHTML =
        htmlRows.join("") ||
        '<tr><td colspan="11" class="table-empty">No attendance records found.</td></tr>';

      if (canManage()) {
        msg(
          "reportMessage",
          `${records.length} record(s) found. Up to 500 latest records can be displayed.`
        );
      }
    } catch (error) {
      rows.innerHTML =
        `<tr><td colspan="11">${esc(error.message || "Could not load attendance.")}</td></tr>`;

      if (canManage()) {
        msg(
          "reportMessage",
          error.message || "Could not load report.",
          true
        );
      }
    }
  }

  async function getLocation() {
    return new Promise((resolve, reject) => {
      if (!navigator.geolocation) {
        return reject(
          new Error("GPS is not available on this device.")
        );
      }

      navigator.geolocation.getCurrentPosition(
        (p) =>
          resolve({
            lat: p.coords.latitude,
            lng: p.coords.longitude,
            accuracy: p.coords.accuracy,
          }),
        (e) => {
          const messages = {
            1: "Please allow location permission in Chrome.",
            2: "Your location could not be detected. Please turn on GPS.",
            3: "GPS request timed out. Please try again.",
          };

          reject(new Error(messages[e.code] || e.message));
        },
        {
          enableHighAccuracy: true,
          timeout: 30000,
          maximumAge: 0,
        }
      );
    });
  }

  async function uploadSelfie(action) {
    if (!capturedSelfie) {
      throw new Error(
        "Please open the camera and capture your selfie first."
      );
    }

    const path =
      `${currentUser.id}/${action}-${Date.now()}.jpg`;

    const { error } = await client.storage
      .from("attendance-selfies")
      .upload(path, capturedSelfie, {
        upsert: false,
        contentType: "image/jpeg",
      });

    if (error) throw error;

    return path;
  }

  async function markAttendance(action) {
    const inButton = $("checkinBtn");
    const outButton = $("checkoutBtn");

    try {
      if (profile?.role !== "employee") {
        throw new Error(
          "Only Employee accounts can mark attendance here."
        );
      }

      const site = $("siteSelect").value;

      if (!site) throw new Error("Please select a work site.");

      if (!capturedSelfie) {
        throw new Error("Please capture your live selfie first.");
      }

      inButton.disabled = true;
      outButton.disabled = true;

      msg("attendanceMessage", "Getting GPS location...");

      const gps = await getLocation();

      msg("attendanceMessage", "Uploading selfie...");

      const selfie = await uploadSelfie(action);

      if (action === "in") {
        const { data: openRow, error: openError } = await client
          .from("attendance")
          .select("id")
          .eq("employee_id", currentUser.id)
          .is("check_out", null)
          .limit(1)
          .maybeSingle();

        if (openError) throw openError;

        if (openRow) {
          throw new Error(
            "You already have an open check-in. Please check out first."
          );
        }

        const { error } = await client.from("attendance").insert({
          employee_id: currentUser.id,
          site_id: site,
          check_in: new Date().toISOString(),
          check_in_lat: gps.lat,
          check_in_lng: gps.lng,
          gps_accuracy: gps.accuracy,
          check_in_selfie: selfie,
          status: "present",
        });

        if (error) throw error;

        msg("attendanceMessage", "Check-in recorded successfully.");
      } else {
        const { data: row, error: findErr } = await client
          .from("attendance")
          .select("id")
          .eq("employee_id", currentUser.id)
          .is("check_out", null)
          .order("check_in", { ascending: false })
          .limit(1)
          .maybeSingle();

        if (findErr) throw findErr;

        if (!row) {
          throw new Error("No open check-in record found.");
        }

        const { error } = await client
          .from("attendance")
          .update({
            check_out: new Date().toISOString(),
            check_out_lat: gps.lat,
            check_out_lng: gps.lng,
            check_out_selfie: selfie,
          })
          .eq("id", row.id);

        if (error) throw error;

        msg("attendanceMessage", "Check-out recorded successfully.");
      }

      capturedSelfie = null;

      $("selfiePreview").style.display = "none";
      $("selfiePreview").removeAttribute("src");
      $("retakeSelfieBtn").style.display = "none";

      msg(
        "cameraMessage",
        "Please capture a new selfie for your next attendance."
      );

      await loadAttendance();
      await loadOverview();
    } catch (e) {
      msg(
        "attendanceMessage",
        e.message || "Attendance could not be recorded.",
        true
      );
    } finally {
      inButton.disabled = false;
      outButton.disabled = false;
    }
  }

  // ---------------- DUTY ROSTER ----------------

  async function loadRosterEmployees() {
    if (!canManageRoster()) return;

    const employeeSelect = $("rosterEmployee");
    if (!employeeSelect) return;

    employeeSelect.innerHTML =
      '<option value="">Loading employees...</option>';

    let query = client
      .from("profiles")
      .select("id,full_name,employee_code,site_id,role,active")
      .eq("active", true)
      .eq("role", "employee")
      .order("full_name")
      .limit(500);

    if (profile.role === "supervisor") {
      query = query.eq("site_id", profile.site_id);
    }

    const { data, error } = await query;

    if (error) {
      employeeSelect.innerHTML =
        '<option value="">Could not load employees</option>';
      msg("rosterMessage", error.message, true);
      return;
    }

    rosterEmployeesCache = data || [];

    employeeSelect.innerHTML =
      '<option value="">Select employee</option>' +
      rosterEmployeesCache
        .map(
          (p) => `
            <option value="${esc(p.id)}">
              ${esc(p.full_name)} (${esc(p.employee_code)})
            </option>
          `
        )
        .join("");

    if (!rosterEmployeesCache.length) {
      employeeSelect.innerHTML =
        '<option value="">No employees available</option>';
    }
  }

  async function loadRoster() {
    const rows = $("rosterRows");
    if (!rows) return;

    rows.innerHTML =
      '<tr><td colspan="8">Loading duty schedule...</td></tr>';

    show("rosterManagerCard", canManageRoster());

    try {
      if (canManageRoster()) {
        await loadRosterEmployees();
      }

      let query = client
        .from("duty_rosters")
        .select(
          "id,employee_id,site_id,duty_date,start_time,end_time,notes"
        )
        .order("duty_date", { ascending: false })
        .order("start_time", { ascending: true })
        .limit(500);

      if (profile.role === "employee") {
        query = query.eq("employee_id", currentUser.id);
      }

      if (profile.role === "supervisor") {
        query = query.eq("site_id", profile.site_id);
      }

      const filterDate = $("rosterFilterDate")?.value;
      if (filterDate) {
        query = query.eq("duty_date", filterDate);
      }

      const { data, error } = await query;
      if (error) throw error;

      const records = data || [];
      rosterRecordsCache = records;

      if (!records.length) {
        rows.innerHTML =
          '<tr><td colspan="8" class="table-empty">No duty records found.</td></tr>';
        return;
      }

      const employeeIds = [
        ...new Set(records.map((r) => r.employee_id).filter(Boolean))
      ];

      const siteIds = [
        ...new Set(records.map((r) => r.site_id).filter(Boolean))
      ];

      const [employeeResult, siteResult] = await Promise.all([
        employeeIds.length
          ? client
              .from("profiles")
              .select("id,full_name,employee_code")
              .in("id", employeeIds)
          : Promise.resolve({ data: [], error: null }),

        siteIds.length
          ? client
              .from("sites")
              .select("id,name")
              .in("id", siteIds)
          : Promise.resolve({ data: [], error: null })
      ]);

      if (employeeResult.error) throw employeeResult.error;
      if (siteResult.error) throw siteResult.error;

      const employeeMap = new Map(
        (employeeResult.data || []).map((p) => [p.id, p])
      );

      const siteMap = new Map(
        (siteResult.data || []).map((s) => [s.id, s])
      );

      const search = (
        $("rosterSearch")?.value || ""
      ).trim().toLowerCase();

      const filteredRecords = records.filter((r) => {
        if (!search) return true;

        const employee = employeeMap.get(r.employee_id);

        return (
          String(employee?.full_name || "")
            .toLowerCase()
            .includes(search) ||
          String(employee?.employee_code || "")
            .toLowerCase()
            .includes(search)
        );
      });

      rows.innerHTML =
        filteredRecords
          .map((r) => {
            const employee = employeeMap.get(r.employee_id);
            const site = siteMap.get(r.site_id);

            return `
              <tr>
                <td>${esc(r.duty_date || "—")}</td>
                <td>${esc(employee?.full_name || "—")}</td>
                <td>${esc(employee?.employee_code || "—")}</td>
                <td>${esc(site?.name || "—")}</td>
                <td>${esc(String(r.start_time || "—").slice(0, 5))}</td>
                <td>${esc(String(r.end_time || "—").slice(0, 5))}</td>
                <td>${esc(r.notes || "—")}</td>
                <td class="roster-actions">
                  ${canManageRoster() ? `
                    <button type="button" class="secondary" data-roster-action="edit" data-roster-id="${esc(r.id)}">Edit</button>
                    <button type="button" class="secondary" data-roster-action="delete" data-roster-id="${esc(r.id)}">Delete</button>
                  ` : "—"}
                </td>
              </tr>
            `;
          })
          .join("") ||
        '<tr><td colspan="8" class="table-empty">No duty records found.</td></tr>';

    } catch (error) {
      rows.innerHTML =
        `<tr><td colspan="8">${esc(error.message || "Could not load duty schedule.")}</td></tr>`;
    }
  }

  function resetRosterEditor() {
    editingRosterId = null;
    $("rosterForm").reset();
    $("rosterDate").value = todayISTInput();
    if (profile?.site_id) $("rosterSite").value = profile.site_id;
    $("saveRosterBtn").textContent = "Assign Duty";
    const cancel = $("cancelRosterEditBtn");
    if (cancel) cancel.hidden = true;
  }

  function editRoster(id) {
    if (!canManageRoster()) return;
    const record = rosterRecordsCache.find((item) => item.id === id);
    if (!record) {
      msg("rosterMessage", "Duty record not found. Refresh and try again.", true);
      return;
    }

    if (!rosterEmployeesCache.some((employee) => employee.id === record.employee_id)) {
      msg("rosterMessage", "This employee is not available in your roster permissions.", true);
      return;
    }

    editingRosterId = id;
    $("rosterEmployee").value = record.employee_id;
    $("rosterSite").value = record.site_id;
    $("rosterDate").value = record.duty_date || "";
    $("rosterStart").value = String(record.start_time || "").slice(0, 5);
    $("rosterEnd").value = String(record.end_time || "").slice(0, 5);
    $("rosterNotes").value = record.notes || "";
    $("saveRosterBtn").textContent = "Update Duty";
    const cancel = $("cancelRosterEditBtn");
    if (cancel) cancel.hidden = false;
    msg("rosterMessage", "Edit duty details, then press Update Duty.");
    $("rosterManagerCard").scrollIntoView({ behavior: "smooth", block: "start" });
  }

  async function deleteRoster(id) {
    if (!canManageRoster()) return;
    const record = rosterRecordsCache.find((item) => item.id === id);
    if (!record) {
      msg("rosterMessage", "Duty record not found. Refresh and try again.", true);
      return;
    }
    if (!confirm("Are you sure you want to delete this duty schedule? This cannot be undone.")) return;

    try {
      const { error } = await client.from("duty_rosters").delete().eq("id", id);
      if (error) throw error;
      if (editingRosterId === id) resetRosterEditor();
      msg("rosterMessage", "Duty schedule deleted successfully.");
      await loadRoster();
    } catch (error) {
      msg("rosterMessage", error.message || "Could not delete duty schedule.", true);
    }
  }

  async function saveRoster(e) {
    e.preventDefault();

    const button = $("saveRosterBtn");

    try {
      if (!canManageRoster()) {
        throw new Error("You do not have permission to assign duty.");
      }

      const employeeId = $("rosterEmployee").value;
      const siteId = $("rosterSite").value;
      const dutyDate = $("rosterDate").value;
      const startTime = $("rosterStart").value;
      const endTime = $("rosterEnd").value;
      const notes = $("rosterNotes").value.trim();

      if (!employeeId) throw new Error("Please select an employee.");
      if (!siteId) throw new Error("Please select a work site.");
      if (!dutyDate) throw new Error("Please select a duty date.");

      if (!startTime || !endTime) {
        throw new Error("Please select duty start and end time.");
      }

      if (startTime === endTime) {
        throw new Error("Start time and end time cannot be the same.");
      }

      if (profile.role === "supervisor" && siteId !== profile.site_id) {
        throw new Error("Supervisor can assign duty only at the assigned work site.");
      }

      const selectedEmployee = rosterEmployeesCache.find(
        (p) => p.id === employeeId
      );

      if (!selectedEmployee) {
        throw new Error("Please select a valid active employee.");
      }

      if (
        profile.role === "supervisor" &&
        selectedEmployee.site_id !== profile.site_id
      ) {
        throw new Error("You can assign duty only to employees of your assigned site.");
      }

      button.disabled = true;
      button.textContent = editingRosterId ? "Updating..." : "Saving...";

      msg("rosterMessage", editingRosterId
        ? "Updating duty schedule..."
        : "Saving duty schedule..."
      );

      const dutyData = {
        employee_id: employeeId,
        site_id: siteId,
        duty_date: dutyDate,
        start_time: startTime,
        end_time: endTime,
        notes: notes || null
      };

      let result;

      if (editingRosterId) {
        result = await client
          .from("duty_rosters")
          .update(dutyData)
          .eq("id", editingRosterId);
      } else {
        result = await client
          .from("duty_rosters")
          .insert({
            ...dutyData,
            created_by: currentUser.id
          });
      }

      if (result.error) throw result.error;

      const wasEditing = Boolean(editingRosterId);
      resetRosterEditor();
      msg("rosterMessage", wasEditing ? "Duty updated successfully." : "Duty assigned successfully.");
      await loadRoster();

    } catch (error) {
      msg(
        "rosterMessage",
        error.message || "Could not save duty schedule.",
        true
      );
    } finally {
      button.disabled = false;
      button.textContent = editingRosterId ? "Update Duty" : "Assign Duty";
    }
  }



  // ---------------- CAMERA & ATTENDANCE EVENTS ----------------

  $("startCameraBtn").addEventListener("click", startCamera);
  $("captureSelfieBtn").addEventListener("click", captureSelfie);
  $("retakeSelfieBtn").addEventListener("click", startCamera);

  $("checkinBtn").addEventListener("click", () =>
    markAttendance("in")
  );

  $("checkoutBtn").addEventListener("click", () =>
    markAttendance("out")
  );

  // ---------------- LOGIN ----------------

  $("loginForm").addEventListener("submit", async (e) => {
    e.preventDefault();

    msg("loginMessage", "Checking login details...");

    try {
      const identifier = $("identifier").value.trim();

      const {
        data: email,
        error: lookupError,
      } = await client.rpc("resolve_login_email", {
        login_identifier: identifier,
      });

      if (lookupError || !email) {
        throw new Error(
          "Employee ID/mobile not found or account is inactive."
        );
      }

      const { error } = await client.auth.signInWithPassword({
        email,
        password: $("password").value,
      });

      if (error) throw error;

      await loadProfile();
    } catch (err) {
      msg(
        "loginMessage",
        err.message || "Login failed.",
        true
      );
    }
  });

  // ---------------- LOGOUT ----------------

  $("logoutBtn").addEventListener("click", async () => {
    stopCamera();

    const { error } = await client.auth.signOut();

    if (error) {
      alert(error.message);
      return;
    }

    window.location.reload();
  });

  // ---------------- WORK SITES ----------------

  $("siteForm").addEventListener("submit", async (e) => {
    e.preventDefault();

    try {
      if (!canManage()) {
        throw new Error("Permission denied.");
      }

      const { error } = await client.from("sites").insert({
        name: $("siteName").value.trim(),
        address: $("siteAddress").value.trim(),
      });

      if (error) throw error;

      $("siteName").value = "";
      $("siteAddress").value = "";

      await loadSites();
      await loadOverview();

      msg("siteMessage", "Work site added successfully.");
    } catch (err) {
      msg("siteMessage", err.message, true);
    }
  });

  // ---------------- EMPLOYEE MANAGEMENT ----------------

  function toggleEmployeeForm(open) {
    show("employeeFormCard", open);

    if (open) {
      $("employeeFormCard").scrollIntoView({
        behavior: "smooth",
        block: "start",
      });
    }
  }

  $("showAddEmployee").addEventListener("click", () =>
    toggleEmployeeForm(true)
  );

  $("quickAddEmployee").addEventListener("click", () => {
    setView("employees");
    toggleEmployeeForm(true);
  });

  $("closeEmployeeForm").addEventListener("click", () =>
    toggleEmployeeForm(false)
  );

  $("cancelEmployeeForm").addEventListener("click", () =>
    toggleEmployeeForm(false)
  );

  $("employeeForm").addEventListener("submit", async (e) => {
    e.preventDefault();

    if (!canCreateStaff()) {
      msg(
        "employeeMessage",
        "Only an active Admin can create staff accounts.",
        true
      );
      return;
    }

    const payload = {
      full_name: $("staffName").value.trim(),
      employee_code: $("staffCode").value.trim(),
      phone: $("staffPhone").value.trim(),
joining_date: $("staffJoiningDate").value || null,
      password: $("staffPassword").value,
      role: $("staffRole").value,
      site_id: $("staffSite").value || null,
    };

    $("createStaffBtn").disabled = true;
    $("createStaffBtn").textContent = "Creating...";

    msg("employeeMessage", "Checking Admin session...");

    try {
      let {
        data: { session },
        error: sessionError,
      } = await client.auth.getSession();

      if (sessionError) throw sessionError;

      if (!session?.access_token) {
        const refreshed = await client.auth.refreshSession();

        if (refreshed.error) throw refreshed.error;

        session = refreshed.data.session;
      }

      if (!session?.access_token) {
        throw new Error(
          "Admin session expired. Please logout and login again."
        );
      }

      if (session.user?.id !== currentUser?.id) {
        throw new Error(
          "Admin session mismatch. Please logout and login again."
        );
      }

      msg(
        "employeeMessage",
        "Sending secure request to create-staff..."
      );

      const { data, error } = await client.functions.invoke(
        "create-staff",
        {
          body: payload,
          headers: {
            Authorization: `Bearer ${session.access_token}`,
          },
        }
      );

      if (error) {
        let details = null;

        try {
          if (error.context) {
            const response =
              typeof error.context.clone === "function"
                ? error.context.clone()
                : error.context;

            details = await response.json();
          }
        } catch (_) {
          details = null;
        }

        throw new Error(
          details?.error ||
          details?.message ||
          error.message ||
          "Staff creation failed."
        );
      }

      if (data?.error) throw new Error(data.error);

      if (!data?.success) {
        throw new Error(
          "The server did not confirm staff account creation."
        );
      }

      msg(
        "employeeMessage",
        `Account created successfully. Employee ID: ${payload.employee_code}`
      );

      $("employeeForm").reset();

      await loadEmployees();
      await loadOverview();
      await loadSites();
    } catch (err) {
      msg(
        "employeeMessage",
        err.message || "Could not create staff account.",
        true
      );
    } finally {
      $("createStaffBtn").disabled = false;
      $("createStaffBtn").textContent = "Create account";
    }
  });

  // ---------------- DUTY ROSTER EVENTS ----------------

  $("rosterForm").addEventListener("submit", saveRoster);

  $("rosterRows").addEventListener("click", (event) => {
    const button = event.target.closest("[data-roster-action]");
    if (!button) return;
    const id = button.dataset.rosterId;
    if (button.dataset.rosterAction === "edit") editRoster(id);
    if (button.dataset.rosterAction === "delete") deleteRoster(id);
  });

  $("cancelRosterEditBtn")?.addEventListener("click", () => {
    resetRosterEditor();
    msg("rosterMessage", "Edit cancelled.");
  });

  $("refreshRoster").addEventListener("click", loadRoster);

  $("searchRoster").addEventListener("click", loadRoster);

  $("clearRosterFilters").addEventListener("click", () => {
    $("rosterFilterDate").value = "";
    $("rosterSearch").value = "";
    loadRoster();
  });

  // ---------------- REFRESH & REPORT FILTERS ----------------

  $("refreshEmployees").addEventListener("click", loadEmployees);
function filterEmployees() {
  const search = ($("employeeSearch")?.value || "").toLowerCase().trim();
  const site = $("employeeSiteFilter")?.value || "";

  document.querySelectorAll("#employeeRows tr[data-site]").forEach(row => {
    const text = row.innerText.toLowerCase();
    const rowSite = row.dataset.site || "";

    const matchesSearch = !search || text.includes(search);
    const matchesSite = !site || rowSite === site;

    row.style.display = matchesSearch && matchesSite ? "" : "none";
  });
}

$("employeeSearch")?.addEventListener("input", filterEmployees);
$("employeeSiteFilter")?.addEventListener("change", filterEmployees);
function loadEmployeeSiteFilter() {
  const select = $("employeeSiteFilter");
  if (!select) return;

  const currentValue = select.value;

  select.innerHTML = '<option value="">All Work Sites</option>' +
    sitesCache.map(site =>
      `<option value="${esc(site.id)}">${esc(site.name)}</option>`
    ).join("");

  select.value = currentValue;
}
  $("refreshAttendance").addEventListener("click", loadAttendance);

  $("applyAttendanceFilters").addEventListener("click", loadAttendance);

  $("clearAttendanceFilters").addEventListener("click", () => {
    $("reportFrom").value = "";
    $("reportTo").value = "";
    $("reportEmployee").value = "";
    $("reportSite").value = "";
    loadAttendance();
  });

  // ---------------- RESTORE SESSION ----------------

  client.auth.getSession().then(({ data, error }) => {
    if (error) {
      msg("loginMessage", error.message, true);
      return;
    }

    if (data.session) {
      loadProfile().catch((e) =>
        msg("loginMessage", e.message, true)
      );
    }
  });
})();
