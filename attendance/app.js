Error(data.error);
      msg(
        "employeeMessage",
        `Account created. Employee ID: ${payload.employee_code}`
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

  $("refreshEmployees").addEventListener("click", loadEmployees);
  $("refreshAttendance").addEventListener("click", loadAttendance);

  client.auth.getSession().then(({ data, error }) => {
    if (error) {
      msg("loginMessage", error.message, true);
      return;
    }
    if (data.session)
      loadProfile().catch((e) => msg("loginMessage", e.message, true));
  });
})();
