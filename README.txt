BRAVEFORCE ATTENDANCE MANAGEMENT — STARTER PROTOTYPE

Included:
- Responsive attendance portal UI with demo role selection (Admin, HR, Supervisor, Employee, Client)
- Dashboard, employee list, client sites, sample roster, attendance approvals, payroll summary and CSV export
- Camera selfie capture and browser GPS capture (requires HTTPS/localhost and device permissions)
- Demo attendance records stored in the current browser's localStorage

IMPORTANT LIMITATIONS:
This is a front-end prototype, NOT a production-ready multi-user system.
- Demo login has no real authentication or password security.
- Browser localStorage is local to one device/browser; different employees cannot share records.
- GPS coordinates and selfies are captured by browser APIs, but server-side verification, anti-spoofing, secure image storage and audit logs are not implemented.
- Payroll values and roster entries are illustrative; no statutory calculations are performed.
- Client and employee role permissions are not yet enforced.

For a real deployment, the next development phase must add:
1. Backend API and secure database (e.g. PostgreSQL)
2. OTP/password authentication, password hashing, role permissions
3. Secure selfie upload/storage, GPS geofencing per client site, server timestamps
4. Supervisor approval workflow, audit logs and tamper-resistant records
5. Configurable shifts, leave, holidays, overtime, salary rules and payslips
6. Client portal, reports, backups, privacy notice and deployment on HTTPS domain

Preview:
Extract ZIP and open index.html. For camera/GPS testing, serve the folder through localhost or HTTPS (not a plain file:// URL).
