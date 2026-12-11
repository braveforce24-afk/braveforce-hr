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
      timeZone: IST, day: "2-digit", month: "2-digit", year: "numeric",
    }).format(new Date(value));
  }

  function formatTime(value) {
    if (!value) return "—";
    return new Intl.DateTimeFormat("en-IN", {
      timeZone: IST, hour: "2-digit", minute: "2-digit",
      second: "2-digit", hour12: true,
    }).format(new Date(value));
  }

  function getISTDayRange() {
    const parts = new Intl.DateTimeFormat("en-GB", {
      timeZone: IST, year: "numeric", month: "2-digit", day: "2-digit",
    }).formatToParts(new Date());
    const values = {};
    parts.forEach((p) => {
      if (p.type !== "literal") values[p.type] = Number(p.value);
    });
    const start = Date.UTC(values.year, values.month - 1, values.day) - 19800000;
    return {
      start: new Date(start).toISOString(),
      end: new Date(start + 86400000).toISOString(),
    };
  }

  // Convert a date selected in the report filter to midnight IST in UTC.
  function istDateBoundary(dateText, endOfDay = false) {
    if (!dateText) return null;
    const [year, month, day] = dateText.split("-").map(Number);
    const utc = Date.UTC(year, month - 1, day) - 19800000 +
      (endOfDay ? 86400000 : 0);
    return new Date(utc).toISOString();
  }

  function todayISTInput() {
    const parts = new Intl.DateTimeFormat("en-CA", {
      timeZone: IST, year: "numeric", month: "2-digit", day: "2-digit",
    }).formatToParts(new Date());
    const v = {};
    parts.forEach((p) => { if (p.type !== "literal") v[p.type] = p.value; });
    return `${v.year}-${v.month}-${v.day}`;
  }

  let currentUser = null;
  let profile = null;
  let sitesCache = [];
  let cameraStream = null;
  let capturedSelfie = null;

  const roleNames = {
    admin: "Admin", hr: "HR", supervisor: "Supervisor", employee: "Employee",
  };

  const msg = (id, text, error = false) => {
    const el = $(id);
    if (el) {
      el.textContent = text;
      el.style.color = error ? "#b42318" : "#16845b";
    }
  };

  const show = (id, yes) => $(id)?.classList.toggle("hidden", !yes);
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  }[c]));

  const canManage = () => ["admin", "hr"].includes(profile?.role);
  const canCreateStaff = () => profile?.role === "admin" && profile?.active === true;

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
        throw new Error("Camera is not available. Please open this website using HTTPS in Chrome.");
      }
      stopCamera();
      capturedSelfie = null;
      $("selfiePreview").style.display = "none";
      $("cameraPreview").style.display = "block";
      $("retakeSelfieBtn").style.display = "none";
      $("captureSelfieBtn").disabled = true;
      msg("cameraMessage", "Opening front camera...");

      cameraStream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: "user", width: { ideal: 1280 }, height: { ideal: 720 } },
        audio: false,
      });
      const video = $("cameraPreview");
      video.srcObject = cameraStream;
      await video.play();
      $("captureSelfieBtn").disabled = false;
      msg("cameraMessage", "Camera is ready. Please capture your selfie.");
    } catch (error) {
      stopCamera();
      msg("cameraMessage", error.message || "Unable to open camera. Please allow camera permission.", true);
    }
  }

  async function captureSelfie() {
    try {
      const video = $("cameraPreview");
      const canvas = $("selfieCanvas");
      if (!cameraStream || !video.videoWidth) throw new Error("Please open the camera first.");
      canvas.width = video.videoWidth;
      canvas.height = video.videoHeight;
      const context = canvas.getContext("2d");
      context.translate(canvas.width, 0);
      context.scale(-1, 1);
      context.drawImage(video, 0, 0, canvas.width, canvas.height);

      const blob = await new Promise((resolve, reject) => {
        canvas.toBlob((result) => result ? resolve(result) : reject(new Error("Could not capture selfie.")), "image/jpeg", 0.85);
      });
      if (blob.size > 8 * 1024 * 1024) throw new Error("Captured selfie is too large. Please try again.");

      capturedSelfie = new File([blob], `selfie-${Date.now()}.jpg`, { type: "image/jpeg" });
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
    document.querySelectorAll(".view").forEach((v) => v.classList.add("hidden"));
    $("view-" + name)?.classList.remove("hidden");
    document.querySelectorAll(".nav-item[data-view]").forEach((b) =>
      b.classList.toggle("active", b.dataset.view === name)
    );
    const labels = {
      overview: "Overview", employees: "Employee management",
      sites: "Work sites", attendance: "Attendance",
    };
    $("pageTitle").textContent = labels[name] || "Overview";
    $("sidebar").classList.remove("open");
    if (name !== "attendance") stopCamera();
    if (name === "employees") loadEmployees();
    if (name === "sites") loadSites();
    if (name === "attendance") loadAttendance();
  }

  document.querySelectorAll(".nav-item[data-view]").forEach((b) =>
    b.addEventListener("click", () => setView(b.dataset.view))
  );
  document.querySelectorAll("[data-goto]").forEach((b) =>
    b.addEventListener("click", () => setView(b.dataset.goto))
  );
  $("menuBtn").addEventListener("click", () => $("sidebar").classList.toggle("open"));

  if (!client) {
    msg("loginMessage", "Supabase configuration or library is unavailable.", true);
    return;
  }

  async function loadProfile() {
    const { data: { user }, error: userError } = await client.auth.getUser();
    if (userError) throw userError;
    currentUser = user;
    if (!user) return;

    const { data, error } = await client.from("profiles")
      .select("id,employee_code,full_name,phone,role,site_id,active")
      .eq("id", user.id).single();
    if (error) throw error;
    profile = data;
    if (!profile.active) throw new Error("Your account is inactive. Contact Admin.");

    show("loginPanel", false);
    show("appPanel", true);
    const displayName = profile.full_name || profile.employee_code || "User";
    $("userName").textContent = displayName;
    $("welcomeName").textContent = displayName.split(" ")[0];
    $("userRole").textContent = roleNames[profile.role] || profile.role;
    $("avatar").textContent = displayName.charAt(0).toUpperCase();
    $("statRole").textContent = roleNames[profile.role] || profile.role;
    $("profileCode").textContent = profile.employee_code || "—";
    $("profilePhone").textContent = profile.phone || "—";
    $("todayLabel").textContent = new Date().toLocaleDateString("en-IN", {
      weekday: "short", day: "numeric", month: "short", year: "numeric", timeZone: IST,
    });

    show("navEmployees", canManage());
    show("navSites", canManage());
    show("quickAddEmployee", canCreateStaff());
    show("quickAddSite", canManage());
    show("showAddEmployee", canCreateStaff());
    show("employeeFormCard", false);
    show("siteManagerCard", canManage());
    show("employeeAttendanceCard", profile.role === "employee");
    show("adminAttendanceReport", canManage());

    await loadSites();
    await loadOverview();
    await loadAttendance();
  }

  async function loadSites() {
    const { data, error } = await client.from("sites")
      .select("id,name,address,active").eq("active", true).order("name");
    if (error) throw error;
    sitesCache = data || [];

    const options = '<option value="">Select work site</option>' +
      sitesCache.map((s) => `<option value="${esc(s.id)}">${esc(s.name)}</option>`).join("");
    $("siteSelect").innerHTML = options;
    $("staffSite").innerHTML = options;
    if (profile?.site_id) {
      $("siteSelect").value = profile.site_id;
      $("staffSite").value = profile.site_id;
    }
    const reportSite = $("reportSite");
    if (reportSite) {
      const previous = reportSite.value;
      reportSite.innerHTML = '<option value="">All work sites</option>' +
        sitesCache.map((s) => `<option value="${esc(s.id)}">${esc(s.name)}</option>`).join("");
      reportSite.value = previous;
    }
    $("profileSite").textContent =
      sitesCache.find((s) => s.id === profile?.site_id)?.name || "Not assigned";
    $("siteRows").innerHTML = sitesCache.map((s) => `
      <tr><td>${esc(s.name)}</td><td>${esc(s.address || "—")}</td>
      <td><span class="status-pill">Active</span></td></tr>
    `).join("") || '<tr><td colspan="3" class="table-empty">No active sites found.</td></tr>';
    $("statSites").textContent = String(sitesCache.length);
  }

  async function loadOverview() {
    const { count, error } = await client.from("profiles")
      .select("id", { count: "exact", head: true }).eq("active", true);
    $("statEmployees").textContent = error ? "—" : String(count ?? 0);

    const range = getISTDayRange();
    const { count: presentCount, error: attendanceError } = await client.from("attendance")
      .select("id", { count: "exact", head: true })
      .gte("check_in", range.start).lt("check_in", range.end);
    $("statPresent").textContent = attendanceError ? "—" : String(presentCount ?? 0);
  }

  async function loadEmployees() {
    if (!canManage()) return;
    const { data, error } = await client.from("profiles")
      .select("full_name,employee_code,phone,role,active")
      .order("full_name").limit(300);
    if (error) {
      $("employeeRows").innerHTML = `<tr><td colspan="5">${esc(error.message)}</td></tr>`;
      return;
    }
    $("employeeRows").innerHTML = (data || []).map((p) => `
      <tr><td>${esc(p.full_name)}</td><td>${esc(p.employee_code)}</td>
      <td>${esc(p.phone || "—")}</td><td>${esc(roleNames[p.role] || p.role)}</td>
      <td><span class="status-pill ${p.active ? "" : "status-off"}">${p.active ? "Active" : "Inactive"}</span></td></tr>
    `).join("") || '<tr><td colspan="5" class="table-empty">No staff profiles found.</td></tr>';
  }

  function gpsCell(lat, lng, accuracy) {
    if (lat == null || lng == null) return "—";
    const url = `https://www.google.com/maps?q=${encodeURIComponent(`${lat},${lng}`)}`;
    const acc = accuracy == null ? "" : ` (±${Math.round(accuracy)}m)`;
    return `<a class="gps-link" href="${url}" target="_blank" rel="noopener">View map</a><small>${esc(Number(lat).toFixed(6))}, ${esc(Number(lng).toFixed(6))}${esc(acc)}</small>`;
  }

  async function signedSelfieLink(path, label) {
    if (!path) return "—";
    const { data, error } = await client.storage.from("attendance-selfies")
      .createSignedUrl(path, SIGNED_URL_SECONDS);
    if (error || !data?.signedUrl) return '<span title="Could not create secure photo link">Unavailable</span>';
    return `<a class="selfie-link" href="${esc(data.signedUrl)}" target="_blank" rel="noopener">${label}</a>`;
  }

  async function loadAttendance() {
    const rows = $("attendanceRows");
    if (!rows) return;
    rows.innerHTML = '<tr><td colspan="11">Loading attendance records...</td></tr>';
    if (canManage()) msg("reportMessage", "Loading report...");

    try {
      let query = client.from("attendance").select(
        "id,employee_id,site_id,check_in,check_out,check_in_lat,check_in_lng,check_out_lat,check_out_lng,gps_accuracy,check_in_selfie,check_out_selfie,status,profiles(full_name,employee_code),sites(name)"
      ).order("check_in", { ascending: false }).limit(500);

      if (!canManage()) query = query.eq("employee_id", currentUser.id);

      if (canManage()) {
        const from = $("reportFrom")?.value;
        const to = $("reportTo")?.value;
        const siteId = $("reportSite")?.value;
        if (from) query = query.gte("check_in", istDateBoundary(from));
        if (to) query = query.lt("check_in", istDateBoundary(to, true));
        if (siteId) query = query.eq("site_id", siteId);
      }

      const { data, error } = await query;
      if (error) throw error;

      let records = data || [];
      if (canManage()) {
        const search = ($("reportEmployee")?.value || "").trim().toLowerCase();
        if (search) {
          records = records.filter((r) =>
            String(r.profiles?.full_name || "").toLowerCase().includes(search) ||
            String(r.profiles?.employee_code || "").toLowerCase().includes(search)
          );
        }
      }

      const htmlRows = await Promise.all(records.map(async (r) => {
        const inPhoto = await signedSelfieLink(r.check_in_selfie, "View Selfie");
        const outPhoto = await signedSelfieLink(r.check_out_selfie, "View Selfie");
        return `<tr>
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
        </tr>`;
      }));

      rows.innerHTML = htmlRows.join("") ||
        '<tr><td colspan="11" class="table-empty">No attendance records found.</td></tr>';
      if (canManage()) {
        msg("reportMessage", `${records.length} record(s) found. Up to 500 latest records can be displayed.`);
      }
    } catch (error) {
      rows.innerHTML = `<tr><td colspan="11">${esc(error.message || "Could not load attendance.")}</td></tr>`;
      if (canManage()) msg("reportMessage", error.message || "Could not load report.", true);
    }
  }

  async function getLocation() {
    return new Promise((resolve, reject) => {
      if (!navigator.geolocation) return reject(new Error("GPS is not available on this device."));
      navigator.geolocation.getCurrentPosition(
        (p) => resolve({ lat: p.coords.latitude, lng: p.coords.longitude, accuracy: p.coords.accuracy }),
        (e) => {
          const messages = {
            1: "Please allow location permission in Chrome.",
            2: "Your location could not be detected. Please turn on GPS.",
            3: "GPS request timed out. Please try again.",
          };
          reject(new Error(messages[e.code] || e.message));
        },
        { enableHighAccuracy: true, timeout: 30000, maximumAge: 0 }
      );
    });
  }

  async function uploadSelfie(action) {
    if (!capturedSelfie) throw new Error("Please open the camera and capture your selfie first.");
    const path = `${currentUser.id}/${action}-${Date.now()}.jpg`;
    const { error } = await client.storage.from("attendance-selfies").upload(path, capturedSelfie, {
      upsert: false, contentType: "image/jpeg",
    });
    if (error) throw error;
    return path;
  }

  async function markAttendance(action) {
    const inButton = $("checkinBtn");
    const outButton = $("checkoutBtn");
    try {
      if (profile?.role !== "employee") throw new Error("Only Employee accounts can mark attendance here.");
      const site = $("siteSelect").value;
      if (!site) throw new Error("Please select a work site.");
      if (!capturedSelfie) throw new Error("Please capture your live selfie first.");

      inButton.disabled = true;
      outButton.disabled = true;
      msg("attendanceMessage", "Getting GPS location...");
      const gps = await getLocation();
      msg("attendanceMessage", "Uploading selfie...");
      const selfie = await uploadSelfie(action);

      if (action === "in") {
        const { data: openRow, error: openError } = await client.from("attendance")
          .select("id").eq("employee_id", currentUser.id).is("check_out", null)
          .limit(1).maybeSingle();
        if (openError) throw openError;
        if (openRow) throw new Error("You already have an open check-in. Please check out first.");

        const { error } = await client.from("attendance").insert({
          employee_id: currentUser.id, site_id: site,
          check_in: new Date().toISOString(), check_in_lat: gps.lat,
          check_in_lng: gps.lng, gps_accuracy: gps.accuracy,
          check_in_selfie: selfie, status: "present",
        });
        if (error) throw error;
        msg("attendanceMessage", "Check-in recorded successfully.");
      } else {
        const { data: row, error: findErr } = await client.from("attendance")
          .select("id").eq("employee_id", currentUser.id).is("check_out", null)
          .order("check_in", { ascending: false }).limit(1).maybeSingle();
        if (findErr) throw findErr;
        if (!row) throw new Error("No open check-in record found.");

        const { error } = await client.from("attendance").update({
          check_out: new Date().toISOString(), check_out_lat: gps.lat,
          check_out_lng: gps.lng, check_out_selfie: selfie,
        }).eq("id", row.id);
        if (error) throw error;
        msg("attendanceMessage", "Check-out recorded successfully.");
      }

      capturedSelfie = null;
      $("selfiePreview").style.display = "none";
      $("selfiePreview").removeAttribute("src");
      $("retakeSelfieBtn").style.display = "none";
      msg("cameraMessage", "Please capture a new selfie for your next attendance.");
      await loadAttendance();
      await loadOverview();
    } catch (e) {
      msg("attendanceMessage", e.message || "Attendance could not be recorded.", true);
    } finally {
      inButton.disabled = false;
      outButton.disabled = false;
    }
  }

  $("startCameraBtn").addEventListener("click", startCamera);
  $("captureSelfieBtn").addEventListener("click", captureSelfie);
  $("retakeSelfieBtn").addEventListener("click", startCamera);
  $("checkinBtn").addEventListener("click", () => markAttendance("in"));
  $("checkoutBtn").addEventListener("click", () => markAttendance("out"));

  $("loginForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    msg("loginMessage", "Checking login details...");
    try {
      const identifier = $("identifier").value.trim();
      const { data: email, error: lookupError } = await client.rpc("resolve_login_email", {
        login_identifier: identifier,
      });
      if (lookupError || !email) throw new Error("Employee ID/mobile not found or account is inactive.");
      const { error } = await client.auth.signInWithPassword({ email, password: $("password").value });
      if (error) throw error;
      await loadProfile();
    } catch (err) {
      msg("loginMessage", err.message || "Login failed.", true);
    }
  });

  $("logoutBtn").addEventListener("click", async () => {
    stopCamera();
    const { error } = await client.auth.signOut();
    if (error) { alert(error.message); return; }
    window.location.reload();
  });

  $("siteForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    try {
      if (!canManage()) throw new Error("Permission denied.");
      const { error } = await client.from("sites").insert({
        name: $("siteName").value.trim(), address: $("siteAddress").value.trim(),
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

  function toggleEmployeeForm(open) {
    show("employeeFormCard", open);
    if (open) $("employeeFormCard").scrollIntoView({ behavior: "smooth", block: "start" });
  }
  $("showAddEmployee").addEventListener("click", () => toggleEmployeeForm(true));
  $("quickAddEmployee").addEventListener("click", () => {
    setView("employees");
    toggleEmployeeForm(true);
  });
  $("closeEmployeeForm").addEventListener("click", () => toggleEmployeeForm(false));
  $("cancelEmployeeForm").addEventListener("click", () => toggleEmployeeForm(false));

  $("employeeForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    if (!canCreateStaff()) {
      msg("employeeMessage", "Only an active Admin can create staff accounts.", true);
      return;
    }
    const payload = {
      full_name: $("staffName").value.trim(),
      employee_code: $("staffCode").value.trim(),
      phone: $("staffPhone").value.trim(),
      password: $("staffPassword").value,
      role: $("staffRole").value,
      site_id: $("staffSite").value || null,
    };
    $("createStaffBtn").disabled = true;
    $("createStaffBtn").textContent = "Creating...";
    msg("employeeMessage", "Checking Admin session...");

    try {
      let { data: { session }, error: sessionError } = await client.auth.getSession();
      if (sessionError) throw sessionError;
      if (!session?.access_token) {
        const refreshed = await client.auth.refreshSession();
        if (refreshed.error) throw refreshed.error;
        session = refreshed.data.session;
      }
      if (!session?.access_token) throw new Error("Admin session expired. Please logout and login again.");
      if (session.user?.id !== currentUser?.id) throw new Error("Admin session mismatch. Please logout and login again.");

      msg("employeeMessage", "Sending secure request to create-staff...");
      const { data, error } = await client.functions.invoke("create-staff", {
        body: payload,
        headers: { Authorization: `Bearer ${session.access_token}` },
      });
      if (error) {
        let details = null;
        try {
          if (error.context) {
            const response = typeof error.context.clone === "function" ? error.context.clone() : error.context;
            details = await response.json();
          }
        } catch (_) { details = null; }
        throw new Error(details?.error || details?.message || error.message || "Staff creation failed.");
      }
      if (data?.error) throw new Error(data.error);
      if (!data?.success) throw new Error("The server did not confirm staff account creation.");

      msg("employeeMessage", `Account created successfully. Employee ID: ${payload.employee_code}`);
      $("employeeForm").reset();
      await loadEmployees();
      await loadOverview();
      await loadSites();
    } catch (err) {
      msg("employeeMessage", err.message || "Could not create staff account.", true);
    } finally {
      $("createStaffBtn").disabled = false;
      $("createStaffBtn").textContent = "Create account";
    }
  });

  $("refreshEmployees").addEventListener("click", loadEmployees);
  $("refreshAttendance").addEventListener("click", loadAttendance);
  $("applyAttendanceFilters").addEventListener("click", loadAttendance);
  $("clearAttendanceFilters").addEventListener("click", () => {
    $("reportFrom").value = "";
    $("reportTo").value = "";
    $("reportEmployee").value = "";
    $("reportSite").value = "";
    loadAttendance();
  });

  client.auth.getSession().then(({ data, error }) => {
    if (error) {
      msg("loginMessage", error.message, true);
      return;
    }
    if (data.session) loadProfile().catch((e) => msg("loginMessage", e.message, true));
  });
})();
