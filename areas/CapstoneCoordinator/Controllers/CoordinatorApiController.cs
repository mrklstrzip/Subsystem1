using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Net;
using System.Web.Mvc;
using MongoDB.Bson;
using MongoDB.Driver;
using Subsystem1.Areas.CapstoneCoordinator.Models;
using static Subsystem1.Data.StudentDb;

namespace Subsystem1.Areas.CapstoneCoordinator.Controllers
{
    public class CoPasswordDto
    {
        public string CurrentPassword { get; set; }
        public string NewPassword { get; set; }
    }

    public class CoIdDto
    {
        public string Id { get; set; }
    }

    public class CoInviteDto
    {
        public List<string> Emails { get; set; }
    }

    public class CoSaveDto
    {
        public string Id { get; set; }
        public List<string> Panelists { get; set; }
        public string Date { get; set; }
        public string Start { get; set; }
        public string End { get; set; }
        public string Room { get; set; }
        public bool Force { get; set; }
    }

    // /CapstoneCoordinator/CoordinatorApi/{me, changePassword, notificationRead, schedule, save, submit,
    //                                      invite, invitations, resendInvite, revokeInvite}
    public class CoordinatorApiController : CoordinatorControllerBase
    {
        protected override bool IsApi { get { return true; } }

        private static string ErrorText(Exception ex)
        {
            bool debug = System.Web.HttpContext.Current != null && System.Web.HttpContext.Current.IsDebuggingEnabled;
            return debug ? "Server error: " + ex.Message : "Something went wrong. Please try again.";
        }

        // Manuscript Management > Notify PM: reminds every Project Manager who has not submitted a manuscript yet.
        // Each one gets a notification in their drawer (once per day) and, when e-mail is set up, an e-mail too.
        [HttpPost]
        public ActionResult notifyPms()
        {
            try
            {
                CoordinatorData data = CoordinatorData.Load(false, onlySubsystem2: true);
                var waiting = data.Schedules
                    .Where(r => !r.HasManuscript && !r.HasSchedule && !String.IsNullOrEmpty(r.ProjectManagerId))
                    .GroupBy(r => r.ProjectManagerId, StringComparer.OrdinalIgnoreCase)
                    .Select(g => g.First().ProjectManagerId)
                    .ToList();

                if (waiting.Count == 0)
                    return Json(new { success = true, total = 0, notified = 0, already = 0, emailed = 0,
                        message = "Every project manager has already submitted a manuscript." });

                string day = NowManila().ToString("yyyy-MM-dd");
                string coordinator = PlainName(Me);
                const string text = "Reminder from the Capstone Coordinator: you have not submitted your manuscript yet. Please submit it as soon as you can.";

                var emails = new Dictionary<string, string[]>(StringComparer.OrdinalIgnoreCase);
                int notified = 0, already = 0;
                foreach (string pmId in waiting)
                {
                    BsonDocument user = FindUserById(pmId);
                    if (user != null) emails[pmId] = new[] { PlainName(user), PmEmail(user, pmId) };

                    if (PushPmReminder(pmId, "submit-reminder:" + day, "Manuscript Not Yet Submitted", text)) notified++;
                    else already++;
                }

                // E-mail is a bonus: if it is not set up, the in-app notification above is still delivered.
                int emailed = 0, noAddress = 0;
                string emailProblem = Subsystem1.Services.Mailer.Problem();   // why e-mail could not be used (shown to the coordinator)
                var noAddressNames = new List<string>();
                foreach (string pmId in waiting)
                {
                    string[] info;
                    if (!emails.TryGetValue(pmId, out info)) noAddressNames.Add("(account not found: " + pmId + ")");
                    else if (info[1] == "") noAddressNames.Add(info[0]);
                }
                noAddress = noAddressNames.Count;
                if (emailProblem == null)
                {
                    try
                    {
                        using (var client = Subsystem1.Services.Mailer.Connect())
                        {
                            foreach (KeyValuePair<string, string[]> pm in emails)
                            {
                                if (pm.Value[1] == "") continue;
                                string html = "<p>Hello " + Subsystem1.Services.Mailer.Html(pm.Value[0]) + ",</p><p>" +
                                    Subsystem1.Services.Mailer.Html(text) + "</p><p>- " + Subsystem1.Services.Mailer.Html(coordinator) + ", Capstone Coordinator</p>";
                                string plain = "Hello " + pm.Value[0] + ",\n\n" + text + "\n\n- " + coordinator + ", Capstone Coordinator";
                                try
                                {
                                    using (var msg = Subsystem1.Services.Mailer.Compose(pm.Value[1], "Reminder: submit your capstone manuscript", html, plain))
                                    {
                                        string sendProblem = Subsystem1.Services.Mailer.TrySend(client, msg);
                                        if (sendProblem == null) emailed++;
                                        else if (emailProblem == null) emailProblem = sendProblem;
                                    }
                                }
                                catch (FormatException) { noAddress++; }
                            }
                        }
                    }
                    catch (Exception)
                    {
                        if (emailProblem == null) emailProblem = "Could not reach the mail server.";
                    }
                }

                // What the coordinator reads in the pop-up: the in-app reminder AND what happened to the e-mails.
                string emailLine = emailed == waiting.Count
                    ? " E-mail sent to " + emailed + " of " + waiting.Count + "."
                    : " E-mail sent to " + emailed + " of " + waiting.Count + "."
                        + (emailProblem != null ? " " + emailProblem : "")
                        + (noAddress > 0 ? " " + noAddress + " project manager" + (noAddress == 1 ? " has" : "s have") + " no e-mail address on file: " + String.Join(", ", noAddressNames) + "." : "");

                CoDb.Log("Reminded " + waiting.Count + " project manager" + (waiting.Count == 1 ? "" : "s") + " to submit their manuscript.");

                return Json(new { success = true, total = waiting.Count, notified = notified, already = already, emailed = emailed,
                    emailProblem = emailProblem, noAddress = noAddress,
                    message = (notified > 0
                        ? "Reminder sent to " + notified + " project manager" + (notified == 1 ? "" : "s") + " who haven't submitted their manuscript."
                        : "All " + waiting.Count + " project manager" + (waiting.Count == 1 ? " was" : "s were") + " already reminded today.") + emailLine });
            }
            catch (Exception ex)
            {
                return Json(new { success = false, message = ErrorText(ex) });
            }
        }

        // Accounts have an ObjectId _id, but newer project manager accounts use their student number
        // (for example "24-1422") as a plain text _id, so look for both.
        private static BsonDocument FindUserById(string id)
        {
            var f = Builders<BsonDocument>.Filter;
            var any = new List<FilterDefinition<BsonDocument>> { f.Eq("_id", id) };
            ObjectId? oid = ParseId(id);
            if (oid.HasValue) any.Add(f.Eq("_id", oid.Value));
            return Users().Find(f.Or(any)).FirstOrDefault();
        }

        // The address of a project manager: the account's e-mail field, or (if that is empty)
        // the address the student was invited with on the PM Invitations page.
        private static string PmEmail(BsonDocument user, string userId)
        {
            string email = Str(user, "email").Trim();
            if (email == "")
            {
                foreach (BsonElement el in user.Elements)
                {
                    string key = el.Name.Replace("-", "").Replace("_", "").ToLowerInvariant();
                    if ((key == "email" || key == "emailaddress") && el.Value != null && el.Value.IsString && el.Value.AsString.Trim() != "")
                    {
                        email = el.Value.AsString.Trim();
                        break;
                    }
                }
            }
            if (email == "")
            {
                try
                {
                    BsonDocument invite = PmInvites.Invites().Find(Builders<BsonDocument>.Filter.Eq("acceptedUserId", userId)).FirstOrDefault();
                    if (invite != null) email = Str(invite, "email").Trim();
                }
                catch { }
            }
            return email;
        }

        // Adds one notification to a student's drawer (student_notifications). Same key twice = only once.
        private static bool PushPmReminder(string studentId, string key, string title, string text)
        {
            var f = Builders<BsonDocument>.Filter;
            var u = Builders<BsonDocument>.Update;
            try
            {
                UpdateResult r = Notifications().UpdateOne(
                    f.And(f.Eq("studentId", studentId), f.Eq("key", key)),
                    u.Combine(
                        u.SetOnInsert("type", "reminder"),
                        u.SetOnInsert("title", title),
                        u.SetOnInsert("text", text),
                        u.SetOnInsert("read", false),
                        u.SetOnInsert("createdAt", DateTime.UtcNow)),
                    new UpdateOptions { IsUpsert = true });
                return r.UpsertedId != null;
            }
            catch (MongoWriteException)
            {
                return false;
            }
        }

        [HttpGet]
        public ActionResult me()
        {
            try
            {
                string middle = Str(Me, "middleName");
                if (middle == "") middle = Str(Me, "middlename");
                return Json(new
                {
                    success = true,
                    me = new
                    {
                        id = IdOf(Me),
                        firstName = Str(Me, "firstName"),
                        lastName = Str(Me, "lastName"),
                        middleName = middle,
                        email = Str(Me, "email"),
                        role = "Capstone Coordinator"
                    }
                }, JsonRequestBehavior.AllowGet);
            }
            catch (Exception ex)
            {
                return Json(new { success = false, message = ErrorText(ex) }, JsonRequestBehavior.AllowGet);
            }
        }

        // Edit Profile: name and e-mail (the picture is replaced by the user's initials).
        [HttpPost]
        public ActionResult updateProfile(Subsystem1.Data.ProfileDto dto)
        {
            try
            {
                string first, middle, last, email;
                string error = Subsystem1.Data.ProfileUpdater.Update(Me, dto, out first, out middle, out last, out email);
                if (error != null) return Json(new { success = false, message = error });

                return Json(new
                {
                    success = true,
                    message = "Profile updated successfully.",
                    me = new { firstName = first, middleName = middle, lastName = last, email = email }
                });
            }
            catch (Exception ex)
            {
                return Json(new { success = false, message = ErrorText(ex) });
            }
        }

        [HttpPost]
        public ActionResult changePassword(CoPasswordDto dto)
        {
            try
            {
                if (dto == null) return Json(new { success = false, message = "No data received." });

                string current = dto.CurrentPassword ?? "";
                string next = dto.NewPassword ?? "";

                if (current == "" || next == "")
                    return Json(new { success = false, message = "Please fill in all password fields." });
                if (next.Length < 8)
                    return Json(new { success = false, message = "New password must be at least 8 characters long." });
                if (next.Length > 128)
                    return Json(new { success = false, message = "New password is too long (128 characters max)." });

                bool currentOk;
                try { currentOk = BCrypt.Net.BCrypt.Verify(current, Str(Me, "password")); }
                catch { currentOk = false; }
                if (!currentOk) return Json(new { success = false, message = "Incorrect current password." });

                if (current == next)
                    return Json(new { success = false, message = "New password must be different from the current password." });

                var u = Builders<BsonDocument>.Update;
                Users().UpdateOne(
                    Builders<BsonDocument>.Filter.Eq("_id", Me["_id"]),
                    u.Combine(u.Set("password", BCrypt.Net.BCrypt.HashPassword(next)), u.Set("updatedAt", DateTime.UtcNow)));

                return Json(new { success = true, message = "Password successfully updated!" });
            }
            catch (Exception ex)
            {
                return Json(new { success = false, message = ErrorText(ex) });
            }
        }

        [HttpPost]
        public ActionResult notificationRead(CoIdDto dto)
        {
            try
            {
                if (dto == null) return Json(new { success = false, message = "No data received." });
                CoordinatorNotifications.MarkRead(DocId(Me), dto.Id);
                return Json(new { success = true });
            }
            catch (Exception ex)
            {
                return Json(new { success = false, message = ErrorText(ex) });
            }
        }

        // One schedule for the pop-ups (generated schedule, under review, defense schedule).
        [HttpGet]
        public ActionResult schedule(string id)
        {
            try
            {
                object detail = CoordinatorData.Detail(id);
                if (detail == null) return Json(new { success = false, message = "Schedule not found." }, JsonRequestBehavior.AllowGet);
                return Json(new { success = true, schedule = detail }, JsonRequestBehavior.AllowGet);
            }
            catch (Exception ex)
            {
                return Json(new { success = false, message = ErrorText(ex) }, JsonRequestBehavior.AllowGet);
            }
        }

        // A submitted manuscript can appear in the PM roster before a schedule document exists.
        // Generate/find that version's schedule on demand so View opens the schedule modal.
        [HttpGet]
        public ActionResult ensureSchedule(string versionId)
        {
            try
            {
                Guid parsedVersion;
                if (!Guid.TryParse(versionId, out parsedVersion))
                    return Json(new { success = false, message = "The manuscript version is invalid." }, JsonRequestBehavior.AllowGet);

                BsonDocument manuscript = Subsystem2Manuscripts.ForVersion(parsedVersion.ToString("D"));
                if (manuscript == null)
                    return Json(new { success = false, message = "The submitted manuscript could not be found." }, JsonRequestBehavior.AllowGet);

                string titleId = DocId(manuscript);
                BsonDocument schedule = Schedules()
                    .Find(Builders<BsonDocument>.Filter.Eq("titleId", titleId))
                    .Sort(Builders<BsonDocument>.Sort.Combine(
                        Builders<BsonDocument>.Sort.Descending("revisionNumber"),
                        Builders<BsonDocument>.Sort.Descending("createdAt")))
                    .FirstOrDefault();

                if (schedule == null)
                {
                    ScheduleGenerator.EnsureGeneratedForSubsystem2Version(parsedVersion.ToString("D"));
                    schedule = Schedules()
                        .Find(Builders<BsonDocument>.Filter.Eq("titleId", titleId))
                        .Sort(Builders<BsonDocument>.Sort.Combine(
                            Builders<BsonDocument>.Sort.Descending("revisionNumber"),
                            Builders<BsonDocument>.Sort.Descending("createdAt")))
                        .FirstOrDefault();
                }

                if (schedule == null)
                    return Json(new { success = false, message = "A defense schedule is not available for this manuscript yet. Check that its defense version is eligible for scheduling." }, JsonRequestBehavior.AllowGet);

                return Json(new
                {
                    success = true,
                    scheduleId = DocId(schedule),
                    date = Str(schedule, "date"),
                    revisionNumber = AnyStr(schedule, "revisionNumber")
                }, JsonRequestBehavior.AllowGet);
            }
            catch (Exception ex)
            {
                return Json(new { success = false, message = ErrorText(ex) }, JsonRequestBehavior.AllowGet);
            }
        }

        // Stream authenticated Cloudinary PDFs through this same-origin endpoint so PDF.js
        // does not depend on Cloudinary CORS configuration.
        [HttpGet]
        public ActionResult manuscript(string id)
        {
            Guid versionId;
            BsonDocument title;
            if (Guid.TryParse(id, out versionId))
            {
                // The reader receives subsystem2Id, preserving the exact selected version.
                title = Subsystem2Manuscripts.ForVersion(versionId.ToString("D"));
            }
            else
            {
                // Legacy Subsystem 1 schedules still use their schedule ObjectId as the file key.
                ObjectId scheduleId;
                if (!ObjectId.TryParse(id, out scheduleId)) return new HttpStatusCodeResult(404);
                BsonDocument scheduleDoc = Schedules().Find(Builders<BsonDocument>.Filter.Eq("_id", scheduleId)).FirstOrDefault();
                if (scheduleDoc == null) return new HttpStatusCodeResult(404);
                title = Subsystem2Manuscripts.LatestForSchedule(
                    Str(scheduleDoc, "titleId"), Str(scheduleDoc, "projectManagerId"), Str(scheduleDoc, "title"));
            }
            string url = title == null ? "" : Str(title, "manuscriptUrl");
            string fileName = title == null ? "" : Str(title, "fileName");
            if (!fileName.EndsWith(".pdf", StringComparison.OrdinalIgnoreCase))
                return new HttpStatusCodeResult(415, "This submission does not contain a PDF manuscript.");

            Uri source;
            if (!Uri.TryCreate(url, UriKind.Absolute, out source) ||
                source.Scheme != Uri.UriSchemeHttps ||
                !(source.Host.Equals("api.cloudinary.com", StringComparison.OrdinalIgnoreCase) ||
                  source.Host.Equals("res.cloudinary.com", StringComparison.OrdinalIgnoreCase)))
                return new HttpStatusCodeResult(404);

            try
            {
                var request = (HttpWebRequest)WebRequest.Create(source);
                request.Method = "GET";
                request.Timeout = 30000;
                request.ReadWriteTimeout = 30000;
                request.UserAgent = "Subsystem1-Manuscript-Viewer";

                using (var upstream = (HttpWebResponse)request.GetResponse())
                using (Stream input = upstream.GetResponseStream())
                {
                    Response.Cache.SetCacheability(System.Web.HttpCacheability.NoCache);
                    Response.Cache.SetNoStore();
                    Response.BufferOutput = false;
                    Response.ContentType = "application/pdf";
                    Response.AddHeader("Content-Disposition", "inline; filename=manuscript.pdf");
                    Response.AddHeader("X-Content-Type-Options", "nosniff");
                    if (upstream.ContentLength >= 0)
                        Response.AddHeader("Content-Length", upstream.ContentLength.ToString());
                    input.CopyTo(Response.OutputStream);
                    return new EmptyResult();
                }
            }
            catch (WebException)
            {
                return new HttpStatusCodeResult(502, "Cloudinary could not provide this manuscript.");
            }
        }

        // Edit panelists / date / time / room. Class overlaps come back as needsConfirm until Force is sent.
        [HttpPost]
        public ActionResult save(CoSaveDto dto)
        {
            try
            {
                if (dto == null) return Json(new { success = false, message = "No data received." });

                var soft = new List<string>();
                string error = ScheduleGenerator.Save(dto.Id, new PlanInput
                {
                    Panelists = dto.Panelists, Date = dto.Date, Start = dto.Start, End = dto.End, Room = dto.Room
                }, dto.Force, soft);

                if (error != null) return Json(new { success = false, message = error });
                if (soft.Count > 0) return Json(new { success = false, needsConfirm = true, conflicts = soft });

                return Json(new { success = true, message = "Schedule saved.", schedule = CoordinatorData.Detail(dto.Id) });
            }
            catch (Exception ex)
            {
                return Json(new { success = false, message = ErrorText(ex) });
            }
        }

        // Submit to the Dean (an open review is marked Resolved).
        [HttpPost]
        public ActionResult submit(CoIdDto dto)
        {
            try
            {
                if (dto == null) return Json(new { success = false, message = "No data received." });

                string error = ScheduleGenerator.Submit(dto.Id, PlainName(Me));
                if (error != null) return Json(new { success = false, message = error });
                return Json(new { success = true, message = "Schedule submitted to the Dean." });
            }
            catch (Exception ex)
            {
                return Json(new { success = false, message = ErrorText(ex) });
            }
        }

        // ---------------- Project Manager invitations ----------------

        private string StudentSignupEndpoint()
        {
            string configured = Environment.GetEnvironmentVariable("SUBSYSTEM2_STUDENT_SIGNUP_URL");
            if (!String.IsNullOrWhiteSpace(configured))
                return ValidateStudentSignupEndpoint(configured);

            Uri currentUrl = Request == null ? null : Request.Url;
            bool runningLocally = currentUrl != null &&
                (currentUrl.IsLoopback || currentUrl.Host.Equals("localhost", StringComparison.OrdinalIgnoreCase));
            if (runningLocally)
            {
                configured = Environment.GetEnvironmentVariable("SUBSYSTEM2_LOCAL_STUDENT_SIGNUP_URL");
                if (!String.IsNullOrWhiteSpace(configured))
                    return ValidateStudentSignupEndpoint(configured);
            }

            return "https://Subsystem2.vercel.app/Account/StudentSignup";
        }

        private static string ValidateStudentSignupEndpoint(string configured)
        {
            Uri signupUri;
            if (!Uri.TryCreate(configured, UriKind.Absolute, out signupUri) ||
                !(signupUri.Scheme == Uri.UriSchemeHttps || Uri.UriSchemeHttp.Equals(signupUri.Scheme, StringComparison.OrdinalIgnoreCase) &&
                    (signupUri.IsLoopback || signupUri.Host.Equals("localhost", StringComparison.OrdinalIgnoreCase))))
                throw new InvalidOperationException("Subsystem 2 student signup URL is not configured safely.");
            return signupUri.AbsoluteUri;
        }

        private static string SignupLink(string token, string endpoint)
        {
            var builder = new UriBuilder(new Uri(endpoint, UriKind.Absolute));
            builder.Query = "token=" + Uri.EscapeDataString(token ?? "");
            return builder.Uri.AbsoluteUri;
        }

        [HttpGet]
        public ActionResult invitations()
        {
            try
            {
                Response.Cache.SetCacheability(System.Web.HttpCacheability.NoCache);
                return Json(new { success = true, invitations = PmInvites.ListAll() }, JsonRequestBehavior.AllowGet);
            }
            catch (Exception ex)
            {
                return Json(new { success = false, message = ErrorText(ex) }, JsonRequestBehavior.AllowGet);
            }
        }

        // Validates each student by e-mail: they get a link to the Sign Up page as a Project Manager.
        // Tells the pop-up which addresses already have an account, so they cannot be invited.
        [HttpPost]
        public ActionResult checkEmails(CoInviteDto dto)
        {
            try
            {
                if (dto == null || dto.Emails == null) return Json(new { success = true, taken = new string[0] });
                return Json(new { success = true, taken = PmInvites.ExistingAccounts(dto.Emails) });
            }
            catch (Exception ex)
            {
                return Json(new { success = false, message = ErrorText(ex) });
            }
        }

        [HttpPost]
        public ActionResult invite(CoInviteDto dto)
        {
            try
            {
                if (dto == null) return Json(new { success = false, message = "No data received." });

                string fatal;
                string signupEndpoint = StudentSignupEndpoint();
                List<InviteResult> results = PmInvites.Send(Me, dto.Emails,
                    token => SignupLink(token, signupEndpoint), out fatal);
                if (fatal != null) return Json(new { success = false, message = fatal });

                int sent = 0, skipped = 0, failed = 0;
                foreach (InviteResult r in results)
                {
                    if (r.Status == "sent" || r.Status == "resent") sent++;
                    else if (r.Status == "failed") failed++;
                    else skipped++;
                }

                return Json(new
                {
                    success = sent > 0,
                    message = sent > 0
                        ? "Sent " + sent + " invitation" + (sent == 1 ? "" : "s") + "."
                        : (failed > 0 ? "The invitations could not be sent." : "No invitations were sent."),
                    sent = sent,
                    skipped = skipped,
                    failed = failed,
                    results = results.Select(r => new
                    {
                        email = r.Email,
                        status = r.Status,
                        message = r.Message
                    })
                });
            }
            catch (Exception ex)
            {
                return Json(new { success = false, message = ErrorText(ex) });
            }
        }

        [HttpPost]
        public ActionResult resendInvite(CoIdDto dto)
        {
            try
            {
                if (dto == null) return Json(new { success = false, message = "No data received." });
                string signupEndpoint = StudentSignupEndpoint();
                string error = PmInvites.Resend(Me, dto.Id,
                    token => SignupLink(token, signupEndpoint));
                if (error != null) return Json(new { success = false, message = error });
                return Json(new { success = true, message = "Invitation sent again." });
            }
            catch (Exception ex)
            {
                return Json(new { success = false, message = ErrorText(ex) });
            }
        }

        [HttpPost]
        public ActionResult revokeInvite(CoIdDto dto)
        {
            try
            {
                if (dto == null) return Json(new { success = false, message = "No data received." });
                string error = PmInvites.Revoke(dto.Id);
                if (error != null) return Json(new { success = false, message = error });
                return Json(new { success = true, message = "Invitation cancelled." });
            }
            catch (Exception ex)
            {
                return Json(new { success = false, message = ErrorText(ex) });
            }
        }
    }
}
