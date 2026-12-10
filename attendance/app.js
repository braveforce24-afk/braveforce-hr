
(() => {
  const $ = id => document.getElementById(id);

  const url = window.BRAVEFORCE_SUPABASE_URL;
  const key = window.BRAVEFORCE_SUPABASE_ANON_KEY;

  const ready = url && key &&
    !url.includes("PASTE_") &&
    !key.includes("PASTE_") &&
    !url.includes("YOUR_") &&
    !key.includes("YOUR_");

  const client = ready && window.supabase
    ? window.supabase.createClient(url, key)
    : null;

  let currentUser = null;
  let profile = null;

  const roleNames = {
    admin: "Admin",
    hr: "HR",
    supervisor: "Supervisor",
    employee: "Employee"
  };

  const msg = (id, text, error = false) => {
    $(id).textContent = text;
    $(id).style.color = error ? "#b42318" : "#187044";
  };

  const show = (id, yes) => {
    $(id).classList.toggle("hidden", !yes);
  };

  if (!client) {
    msg(
      "loginMessage",
      "Supabase सेटिंग या Supabase Library उपलब्ध नहीं है।",
      true
    );
  }

  async function loadProfile() {
    const { data: { user }, error: userError } =
      await client.auth.getUser();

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
      throw new Error("आपका अकाउंट निष्क्रिय है। Admin से संपर्क करें।");
    }

    show("loginPanel", false);
    show("appPanel", true);

    $("welcome").textContent =
      `नमस्ते, ${profile.full_name || profile.employee_code || "User"}`;

    $("roleLine").textContent =
      `Role: ${roleNames[profile.role] || profile.role}`;

    show("adminTools", ["admin", "hr"].includes(profile.role));

    await loadSites();
    await loadAttendance();
  }

  async function loadSites() {
    const { data, error } = await client
      .from("sites")
      .select("id,name")
      .eq("active", true)
      .order("name");

    if (error) throw error;

    $("siteSelect").innerHTML =
      '<option value="">साइट चुनें</option>' +
      (data || []).map(s =>
        `<option value="${s.id}">${escapeHtml(s.name)}</option>`
      ).join("");

    if (profile.site_id) {
      $("siteSelect").value = profile.site_id;
    }
  }

  function escapeHtml(s) {
    return String(s || "").replace(/[&<>"']/g, c => ({
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#39;"
    }[c]));
  }

  async function loadAttendance() {
    const { data, error } = await client
      .from("attendance")
      .select("id,employee_id,site_id,check_in,check_out,status,profiles(full_name,employee_code),sites(name)")
      .order("check_in", { ascending: false })
      .limit(50);

    if (error) throw error;

    $("attendanceRows").innerHTML =
      (data || []).map(r => `
        <tr>
          <td>${new Date(r.check_in).toLocaleDateString("en-IN")}</td>
          <td>${escapeHtml(r.profiles?.full_name || r.profiles?.employee_code || "")}</td>
          <td>${escapeHtml(r.sites?.name || "")}</td>
          <td>${new Date(r.check_in).toLocaleTimeString("en-IN")}</td>
          <td>${r.check_out ? new Date(r.check_out).toLocaleTimeString("en-IN") : "—"}</td>
          <td>${escapeHtml(r.status || "present")}</td>
        </tr>
      `).join("") ||
      '<tr><td colspan="6">अभी कोई Attendance रिकॉर्ड नहीं है।</td></tr>';
  }

  async function getLocation() {
    return new Promise((resolve, reject) => {
      if (!navigator.geolocation) {
        return reject(new Error("इस डिवाइस में GPS उपलब्ध नहीं है।"));
      }

      navigator.geolocation.getCurrentPosition(
        p => resolve({
          lat: p.coords.latitude,
          lng: p.coords.longitude,
          accuracy: p.coords.accuracy
        }),
        e => reject(new Error(e.message)),
        {
          enableHighAccuracy: true,
          timeout: 20000
        }
      );
    });
  }

  async function photoPath() {
    const f = $("selfie").files[0];

    if (!f) {
      throw new Error("Attendance के लिए selfie/photo चुनें।");
    }

    if (!f.type.startsWith("image/")) {
      throw new Error("कृपया image file चुनें।");
    }

    if (f.size > 8 * 1024 * 1024) {
      throw new Error("Photo 8 MB से छोटी होनी चाहिए।");
    }

    const path =
      `${currentUser.id}/${Date.now()}-${f.name.replace(/[^a-zA-Z0-9._-]/g, "_")}`;

    const { error } = await client.storage
      .from("attendance-selfies")
      .upload(path, f, {
        upsert: false,
        contentType: f.type
      });

    if (error) throw error;

    return path;
  }

  async function attendance(action) {
    try {
      if (!profile || profile.role !== "employee") {
        throw new Error("इस स्क्रीन से Check-in/Check-out केवल Employee कर सकता है।");
      }

      const site = $("siteSelect").value;

      if (!site) {
        throw new Error("पहले Work Site चुनें।");
      }

      const gps = await getLocation();
      const selfie = await photoPath();

      if (action === "in") {
        const { error } = await client
          .from("attendance")
          .insert({
            employee_id: currentUser.id,
            site_id: site,
            check_in: new Date().toISOString(),
            check_in_lat: gps.lat,
            check_in_lng: gps.lng,
            gps_accuracy: gps.accuracy,
            check_in_selfie: selfie,
            status: "present"
          });

        if (error) throw error;

        msg("attendanceMessage", "Check-in दर्ज हो गया।");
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
          throw new Error("खुला हुआ Check-in रिकॉर्ड नहीं मिला।");
        }

        const { error } = await client
          .from("attendance")
          .update({
            check_out: new Date().toISOString(),
            check_out_lat: gps.lat,
            check_out_lng: gps.lng,
            check_out_selfie: selfie
          })
          .eq("id", row.id);

        if (error) throw error;

        msg("attendanceMessage", "Check-out दर्ज हो गया।");
      }

      await loadAttendance();

    } catch (e) {
      msg(
        "attendanceMessage",
        e.message || "Attendance दर्ज नहीं हो सकी।",
        true
      );
    }
  }

  $("loginForm").addEventListener("submit", async e => {
    e.preventDefault();

    if (!client) return;

    msg("loginMessage", "लॉगिन जाँचा जा रहा है...");

    try {
      const identifier = $("identifier").value.trim();

      const { data: email, error: lookupError } =
        await client.rpc("resolve_login_email", {
          login_identifier: identifier
        });

      if (lookupError || !email) {
        throw new Error(
          "Employee ID/मोबाइल नंबर नहीं मिला या अकाउंट सक्रिय नहीं है।"
        );
      }

      const { error } = await client.auth.signInWithPassword({
        email,
        password: $("password").value
      });

      if (error) throw error;

      await loadProfile();

    } catch (err) {
      msg(
        "loginMessage",
        err.message || "लॉगिन नहीं हुआ।",
        true
      );
    }
  });

  $("logoutBtn").addEventListener("click", async () => {
    if (!client) return;

    const { error } = await client.auth.signOut();

    if (error) {
      msg("loginMessage", error.message, true);
      return;
    }

    window.location.reload();
  });

  $("checkinBtn").addEventListener("click", () => attendance("in"));

  $("checkoutBtn").addEventListener("click", () => attendance("out"));

  $("siteForm").addEventListener("submit", async e => {
    e.preventDefault();

    try {
      if (!["admin", "hr"].includes(profile?.role)) {
        throw new Error("अनुमति नहीं है।");
      }

      const { error } = await client
        .from("sites")
        .insert({
          name: $("siteName").value.trim(),
          address: $("siteAddress").value.trim()
        });

      if (error) throw error;

      $("siteName").value = "";
      $("siteAddress").value = "";

      await loadSites();

      msg("attendanceMessage", "नई साइट जोड़ दी गई।");

    } catch (err) {
      msg("attendanceMessage", err.message, true);
    }
  });

  if (client) {
    client.auth.getSession().then(({ data, error }) => {
      if (error) {
        msg("loginMessage", error.message, true);
        return;
      }

      if (data.session) {
        loadProfile().catch(e =>
          msg("loginMessage", e.message, true)
        );
      }
    });
  }
})();
