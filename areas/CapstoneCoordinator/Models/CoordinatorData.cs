using System;
using System.Collections.Generic;
using System.Globalization;
using System.Linq;
using MongoDB.Bson;
using MongoDB.Driver;
using Subsystem1.Data;
using static Subsystem1.Data.StudentDb;

namespace Subsystem1.Areas.CapstoneCoordinator.Models
{
    public class SchedRow
    {
        public string Id { get; set; }
        public string Title { get; set; }
        public string Author { get; set; }
        public string ProjectManagerId { get; set; }
        public string ManuscriptRecordId { get; set; }
        public string Adviser { get; set; }
        public string Room { get; set; }
        public string Time { get; set; }
        public string Program { get; set; }
        public string Section { get; set; }
        public string Type { get; set; }
        public string TypeClass { get { return Type == "Re-defense" ? "redefense" : "first-defense"; } }
        public string SchoolYear { get; set; }
        public DateTime? SubmittedAt { get; set; }
        public DateTime? Date { get; set; }
        public string Status { get; set; }
        public bool Declined { get; set; }
        public bool HasSchedule { get; set; }
        public bool HasManuscript { get; set; }
        // false for a submitted manuscript whose version cannot be scheduled yet (used by the Schedule Management UI)
        public bool Schedulable { get; set; }

        public string Badge { get { return CoDb.SectionLabel(Section, Program); } }
        public string BadgeClass { get { return CoDb.BadgeClass(Program); } }
        public string StatusLabel
        {
            get
            {
                if (!HasManuscript) return "No manuscript";   // the student has not submitted a manuscript yet
                return Status == "submitted" || Status == "under-review"
                    ? "Submitted"
                    : "To be submitted";
            }
        }
        public string DateText
        {
            get
            {
                return SubmittedAt.HasValue
                    ? SubmittedAt.Value.ToString("MM-dd-yy", CultureInfo.InvariantCulture)
                    : "-------";
            }
        }

        // Manuscript Management / Schedule Management UI: the day the student submitted the manuscript
        public string SubmittedText
        {
            get
            {
                return SubmittedAt.HasValue
                    ? SubmittedAt.Value.ToString("MM-dd-yy", CultureInfo.InvariantCulture)
                    : "-------";
            }
        }

        // Manuscript Management / Schedule Management UI: one status for the whole row
        public string StatusText
        {
            get
            {
                if (!HasManuscript || String.IsNullOrWhiteSpace(Title)) return "Not Submitted";
                if (Declined) return "Rejected";
                if (!HasSchedule) return "Not Scheduled";
                return Status == "under-review" ? "Under Review"
                    : Status == "submitted" ? "Submitted"
                    : "To Submit";
            }
        }
        public string StatusClass
        {
            get
            {
                string text = StatusText;
                return text == "Not Submitted" || text == "Not Scheduled" ? "not-submitted"
                    : text == "Rejected" ? "rejected"
                    : text == "Under Review" ? "under-review"
                    : text == "Submitted" ? "submitted"
                    : "to-submit";
            }
        }
    }

    public class DefenseRow
    {
        public string Id { get; set; }
        public string Title { get; set; }
        public string Author { get; set; }
        public string Adviser { get; set; }
        public string Type { get; set; }
        public string TypeClass { get { return Type == "Re-defense" ? "redefense" : "first-defense"; } }
        public string Program { get; set; }
        public string Section { get; set; }
        public DateTime Date { get; set; }
        public int Start { get; set; }
        public int End { get; set; }
        public string Room { get; set; }
        public string Building { get; set; }
        public string Status { get; set; }

        public string Badge { get { return CoDb.SectionLabel(Section, Program); } }
        public string BadgeClass { get { return CoDb.BadgeClass(Program); } }
        public string StatusLabel
        {
            get
            {
                return Status == "completed" ? "Completed"
                    : Status == "ongoing" ? "Ongoing"
                    : "Upcoming";
            }
        }
        public string DateText { get { return Date.ToString("MM-dd-yy", CultureInfo.InvariantCulture); } }
        public string TimeText { get { return CoDb.FmtCompact(Start) + " - " + CoDb.FmtCompact(End); } }
        public string ShortDate { get { return Date.ToString("MMM d", CultureInfo.InvariantCulture); } }
        public string ShortTime
        {
            get
            {
                return CoDb.FmtCompact(Start).Replace(":00", "") + " - " +
                       CoDb.FmtCompact(End).Replace(":00", "");
            }
        }
    }

    public class ConflictRow
    {
        public string Id { get; set; }
        public string ScheduleId { get; set; }
        public string Title { get; set; }
        public string Program { get; set; }
        public string Section { get; set; }
        public string SchoolYear { get; set; }
        public string Room { get; set; }
        public string Building { get; set; }
        public string Type { get; set; }
        public string Description { get; set; }
        public DateTime DetectedAt { get; set; }
        public DateTime? ResolvedAt { get; set; }
        public bool Resolved { get; set; }
        public List<KeyValuePair<string, string>> Steps { get; set; }

        public ConflictRow()
        {
            Steps = new List<KeyValuePair<string, string>>();
        }

        public string Badge { get { return CoDb.SectionLabel(Section, Program); } }
        public string BadgeClass { get { return CoDb.BadgeClass(Program); } }
        public string DetectedText
        {
            get { return DetectedAt.ToString("M-d-yyyy", CultureInfo.InvariantCulture); }
        }
        public string ResolvedText
        {
            get
            {
                return ResolvedAt.HasValue
                    ? ResolvedAt.Value.ToString("M-d-yyyy", CultureInfo.InvariantCulture)
                    : "-------";
            }
        }
        public int StepsDone { get { return Resolved ? Steps.Count : Math.Max(0, Steps.Count - 1); } }
    }

    public class ActivityRow
    {
        public DateTime At { get; set; }
        public string Text { get; set; }
    }

    /// <summary>What the Coordinator pages show, read from MongoDB.</summary>
    public class CoordinatorData
    {
        public List<SchedRow> Schedules { get; private set; }
        public List<DefenseRow> Defenses { get; private set; }
        public List<ConflictRow> Conflicts { get; private set; }
        public List<ActivityRow> Recent { get; private set; }
        public List<string> FacultyNames { get; private set; }
        public List<string> RoomNames { get; private set; }
        public Dictionary<string, string> RoomBuildings { get; private set; }
        public int SchedulePage { get; private set; }
        public int SchedulePageSize { get; private set; }
        public int ScheduleTotalCount { get; private set; }
        public int SchedulePageCount { get { return ScheduleTotalCount == 0 ? 1 : (int)Math.Ceiling(ScheduleTotalCount / (double)SchedulePageSize); } }
        public int DefensePage { get; private set; }
        public int DefensePageSize { get; private set; }
        public int DefenseTotalCount { get; private set; }
        public int DefensePageCount { get { return DefenseTotalCount == 0 ? 1 : (int)Math.Ceiling(DefenseTotalCount / (double)DefensePageSize); } }
        public int ConflictPage { get; private set; }
        public int ConflictPageSize { get; private set; }
        public int ConflictTotalCount { get; private set; }
        public int ConflictPageCount { get { return ConflictTotalCount == 0 ? 1 : (int)Math.Ceiling(ConflictTotalCount / (double)ConflictPageSize); } }

        public CoordinatorData()
        {
            Schedules = new List<SchedRow>();
            Defenses = new List<DefenseRow>();
            Conflicts = new List<ConflictRow>();
            Recent = new List<ActivityRow>();
            FacultyNames = new List<string>();
            RoomNames = new List<string>();
            RoomBuildings = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase);
            SchedulePage = 1;
            SchedulePageSize = 8;
            ScheduleTotalCount = 0;
            DefensePage = 1;
            DefensePageSize = 8;
            DefenseTotalCount = 0;
            ConflictPage = 1;
            ConflictPageSize = 8;
            ConflictTotalCount = 0;
        }

        public void SetSchedulePage(int requestedPage, int pageSize = 8)
        {
            SchedulePageSize = Math.Max(1, pageSize);
            ScheduleTotalCount = Schedules.Count;
            int pageCount = SchedulePageCount;
            SchedulePage = Math.Max(1, Math.Min(requestedPage, pageCount));
            Schedules = Schedules.Skip((SchedulePage - 1) * SchedulePageSize).Take(SchedulePageSize).ToList();
        }

        // Most recent defense date (and latest time that day) first. Used by the Admin Defense Schedule page;
        // call it before SetDefensePage so the paging follows this order.
        public void SortDefensesNewestFirst()
        {
            Defenses = Defenses.OrderByDescending(d => d.Date).ThenByDescending(d => d.Start).ToList();
        }

        public void SetDefensePage(int requestedPage, int pageSize = 8)
        {
            DefensePageSize = Math.Max(1, pageSize);
            DefenseTotalCount = Defenses.Count;
            DefensePage = Math.Max(1, Math.Min(requestedPage, DefensePageCount));
            Defenses = Defenses.Skip((DefensePage - 1) * DefensePageSize).Take(DefensePageSize).ToList();
        }

        public void SetConflictPage(int requestedPage, int pageSize = 8)
        {
            ConflictPageSize = Math.Max(1, pageSize);
            ConflictTotalCount = Conflicts.Count;
            ConflictPage = Math.Max(1, Math.Min(requestedPage, ConflictPageCount));
            Conflicts = Conflicts.Skip((ConflictPage - 1) * ConflictPageSize).Take(ConflictPageSize).ToList();
        }

        public int ToSubmit { get { return Schedules.Count(s => s.Status == "to-submit"); } }

        // Top 3 rows for the "To Submit" table on the Admin and Capstone Coordinator dashboards:
        // only manuscripts the coordinator has not submitted yet, most recently submitted by the student first.
        // Load with onlySubsystem2: true so the order matches the Manuscript Management page that View All opens.
        public List<SchedRow> ToSubmitRecent
        {
            get
            {
                return Schedules
                    .Where(s => s.StatusLabel == "To be submitted" && !String.IsNullOrWhiteSpace(s.Title))
                    .OrderByDescending(s => s.SubmittedAt.HasValue)
                    .ThenByDescending(s => s.SubmittedAt)
                    .Take(3)
                    .ToList();
            }
        }

        public int UnderReview { get { return Conflicts.Count(c => !c.Resolved); } }
        public int TotalDefenses { get { return Defenses.Count; } }
        public IEnumerable<DefenseRow> Upcoming
        {
            get { return Defenses.Where(d => d.Status != "completed").OrderBy(d => d.Date).ThenBy(d => d.Start); }
        }

        /// <param name="generate">Generate schedules for titles that have no schedule yet.</param>
        public static CoordinatorData Load(bool generate, bool onlySubsystem2 = false, bool includeNotSubmitted = false, bool syncSubmissionStatus = true)
        {
            if (generate)
            {
                try { ScheduleGenerator.EnsureGenerated(); }
                catch { /* show what is already there; the next page load tries again */ }
            }

            var data = new CoordinatorData();
            DateTime now = NowManila();
            List<EngRoom> availableRooms;
            var buildingOfRoom = PlanContext.BuildingNamesByRoom(out availableRooms);

            List<BsonDocument> docs = Schedules().Find(new BsonDocument()).ToList();

            List<BsonDocument> subsystem2Manuscripts = new List<BsonDocument>();
            List<BsonDocument> rosterManuscripts = new List<BsonDocument>();
            List<BsonDocument> allManuscripts = new List<BsonDocument>();
            if (onlySubsystem2)
                Subsystem2Manuscripts.CoordinatorTitleLists(out subsystem2Manuscripts, out rosterManuscripts, out allManuscripts);
            var subsystem2ById = subsystem2Manuscripts
                .Where(manuscript => DocId(manuscript) != "")
                .GroupBy(DocId, StringComparer.OrdinalIgnoreCase)
                .ToDictionary(group => group.Key, group => group.First(), StringComparer.OrdinalIgnoreCase);
            // A manuscript stops being a "scheduling candidate" once its schedule is submitted, so the schedule's
            // title must also be looked up in the roster list; otherwise a submitted schedule is dropped and the
            // table keeps showing "To be submitted".
            var knownManuscripts = new Dictionary<string, BsonDocument>(subsystem2ById, StringComparer.OrdinalIgnoreCase);
            foreach (BsonDocument rosterItem in rosterManuscripts.Concat(allManuscripts))
            {
                string rosterId = DocId(rosterItem);
                if (rosterId != "" && !knownManuscripts.ContainsKey(rosterId)) knownManuscripts[rosterId] = rosterItem;
            }
            List<BsonDocument> users = onlySubsystem2 ? Users().Find(new BsonDocument()).ToList() : null;
            List<BsonDocument> accountRequests = onlySubsystem2 ? Requests().Find(new BsonDocument()).ToList() : null;
            if (onlySubsystem2)
            {
                docs = docs.Where(d => knownManuscripts.ContainsKey(Str(d, "titleId")))
                    // one schedule per student AND revision, so a 1st Defense and its Re-defense both stay in the list
                    .GroupBy(d => ScheduleManagerId(d, knownManuscripts) + "|" + ScheduleRevision(d, knownManuscripts), StringComparer.OrdinalIgnoreCase)
                    .Select(group => group
                        .OrderByDescending(d => ScheduleRevision(d, knownManuscripts))
                        // a schedule already sent to the Dean wins over a duplicate that is still "to submit"
                        .ThenByDescending(d => CoDb.CoStatus(d) == "submitted" ? 1 : 0)
                        .ThenByDescending(d => Stamp(d, "updatedAt") ?? Stamp(d, "createdAt") ?? DateTime.MinValue)
                        .First())
                    .ToList();
            }

            var revisionNumbers = new Dictionary<string, int>(StringComparer.OrdinalIgnoreCase);
            var submissionDates = new Dictionary<string, DateTime>(StringComparer.OrdinalIgnoreCase);
            foreach (var source in knownManuscripts)
            {
                int version;
                if (int.TryParse(AnyStr(source.Value, "versionNumber"), NumberStyles.Integer, CultureInfo.InvariantCulture, out version))
                    revisionNumbers[source.Key] = version;
                DateTime? submitted = Stamp(source.Value, "submittedAt");
                if (submitted.HasValue) submissionDates[source.Key] = submitted.Value;
            }

            // Resolve legacy schedule records that do not contain their own title.
            var titleOids = docs
                .Where(d => Str(d, "title") == "")
                .Select(d => ParseId(Str(d, "titleId")))
                .Where(o => o.HasValue)
                .Select(o => o.Value)
                .ToList();

            var titles = new Dictionary<string, BsonDocument>();
            if (titleOids.Count > 0)
            {
                foreach (BsonDocument t in Titles()
                    .Find(Builders<BsonDocument>.Filter.In("_id", titleOids))
                    .ToList())
                {
                    titles[DocId(t)] = t;
                }
            }

            foreach (BsonDocument d in docs)
            {
                string status = CoDb.CoStatus(d);
                BsonDocument t;
                string tid = Str(d, "titleId");
                bool haveTitle = tid != "" && titles.TryGetValue(tid, out t);
                t = haveTitle ? titles[tid] : null;

                string title = Str(d, "title") != ""
                    ? Str(d, "title")
                    : (t == null ? "" : Str(t, "title"));

                if (title == "") continue;

                string program = CoDb.ProgramCode(
                    Str(d, "program") != "" ? Str(d, "program") : (t == null ? "" : Str(t, "program")));

                string section = Str(d, "section") != ""
                    ? Str(d, "section")
                    : (t == null ? "" : Str(t, "section"));

                string author = Str(d, "manager") != ""
                    ? Str(d, "manager")
                    : (t == null ? "" : Str(t, "projectManager"));
                string group = FirstText(Str(d, "group"), Str(d, "groupName"), t == null ? "" : Str(t, "group"), t == null ? "" : Str(t, "groupName"));
                if (group != "") author = author + " (" + group + ")";

                string adviser = Str(d, "adviser") != ""
                    ? Str(d, "adviser")
                    : (t == null ? "" : Str(t, "adviser"));

                DateTime? day = CoDb.ParseDay(Str(d, "date"));
                int revision;
                if (!int.TryParse(AnyStr(d, "revisionNumber"), NumberStyles.Integer, CultureInfo.InvariantCulture, out revision) || revision < 1)
                {
                    if (!revisionNumbers.TryGetValue(tid, out revision))
                    {
                        if (!int.TryParse(AnyStr(t, "versionNumber"), NumberStyles.Integer, CultureInfo.InvariantCulture, out revision)) revision = 1;
                    }
                }

                DateTime submittedAt;
                DateTime? submissionDate = submissionDates.TryGetValue(tid, out submittedAt)
                    ? (DateTime?)submittedAt
                    : Stamp(d, "submittedAt") ?? Stamp(d, "createdAt") ?? Stamp(d, "updatedAt") ?? (t == null ? (DateTime?)null : Stamp(t, "submittedAt"));

                if (status != null)
                {
                    data.Schedules.Add(new SchedRow
                    {
                        Id = DocId(d),
                        ProjectManagerId = Str(d, "projectManagerId") != "" ? Str(d, "projectManagerId") : Str(t, "studentId"),
                        ManuscriptRecordId = tid,
                        Title = title,
                        Author = author,
                        Adviser = adviser,
                        Room = Str(d, "roomName") != "" ? Str(d, "roomName") : "-",
                        Time = Minutes(d, "start").HasValue && Minutes(d, "end").HasValue
                            ? CoDb.FmtCompact(Minutes(d, "start").Value) + " - " + CoDb.FmtCompact(Minutes(d, "end").Value)
                            : "-",
                        Program = program,
                        Section = section,
                        Type = revision == 2 ? "Re-defense" : "1st Defense",
                        SubmittedAt = submissionDate,
                        // always a whole school year such as "2026-2027" (June to May), never just "2026"
                        SchoolYear = submissionDate.HasValue ? Subsystem1.Data.SchoolYear.Of(submissionDate.Value)
                            : day.HasValue ? Subsystem1.Data.SchoolYear.Of(day.Value)
                            : NormalizeSchoolYear(FirstText(Str(d, "schoolYear"), Str(d, "academicYear"))),
                        Date = day,
                        Status = status,
                        HasSchedule = true,
                        HasManuscript = true,
                        Schedulable = true,
                        Declined = CoDb.StatusOf(d) == "declined" ||
                                   CoDb.StatusOf(d) == "rejected"
                    });
                }

                string raw = CoDb.StatusOf(d);
                int? st = Minutes(d, "start");
                int? en = Minutes(d, "end");

                if ((raw == "approved" || raw == "completed" || raw == "complete") &&
                    day.HasValue && st.HasValue && en.HasValue)
                {
                    DateTime from = day.Value.AddMinutes(st.Value);
                    DateTime to = day.Value.AddMinutes(en.Value);
                    string defenseStatus = raw != "approved" || to < now
                        ? "completed"
                        : (from <= now ? "ongoing" : "upcoming");

                    string room = Str(d, "roomName");

                    data.Defenses.Add(new DefenseRow
                    {
                        Id = DocId(d),
                        Title = title,
                        Author = author,
                        Adviser = adviser,
                        Type = revision == 2 ? "Re-defense" : "1st Defense",
                        Program = program,
                        Section = section,
                        Date = day.Value,
                        Start = st.Value,
                        End = en.Value,
                        Room = room != "" ? room : "TBA",
                        Building = BuildingOf(d, buildingOfRoom),
                        Status = defenseStatus
                    });
                }
            }

            data.Schedules = data.Schedules
                .OrderByDescending(s => s.SubmittedAt.HasValue)
                .ThenByDescending(s => s.SubmittedAt)
                .ThenBy(s => s.Title, StringComparer.OrdinalIgnoreCase)
                .ToList();

            if (onlySubsystem2)
            {
                var usersById = users.ToDictionary(DocId, StringComparer.OrdinalIgnoreCase);

                foreach (BsonDocument manager in users.Where(user => IsActive(user) && IsProjectManagerRosterAccount(user)))
                {
                    string managerId = DocId(manager);
                    string studentNumber = FirstText(
                        Str(manager, "studentId"),
                        Str(manager, "studentID"),
                        Str(manager, "idNumber"));

                    // the latest manuscript of each of this student's titles (usually just one)
                    List<BsonDocument> managerManuscripts = rosterManuscripts
                        .Where(item => RosterRecordBelongsToStudent(item, managerId, studentNumber))
                        .OrderByDescending(item => RevisionNumber(item))
                        .ThenByDescending(item => Stamp(item, "submittedAt") ?? DateTime.MinValue)
                        .ToList();

                    // every manuscript/revision of this student, used to find their schedule rows
                    var manuscriptIds = new HashSet<string>(
                        allManuscripts.Concat(managerManuscripts)
                            .Where(item => RosterRecordBelongsToStudent(item, managerId, studentNumber))
                            .Select(item => DocId(item)),
                        StringComparer.OrdinalIgnoreCase);

                    List<SchedRow> scheduledRows = data.Schedules.Where(row =>
                        String.Equals(row.ProjectManagerId, managerId, StringComparison.OrdinalIgnoreCase) ||
                        (!String.IsNullOrEmpty(row.ManuscriptRecordId) && manuscriptIds.Contains(row.ManuscriptRecordId))).ToList();

                    string adviser = ResolveRosterAdviser(manager, usersById, accountRequests, managerId, studentNumber);

                    string program = CoDb.ProgramCode(Str(manager, "program"));
                    string section = Str(manager, "section");
                    string managerName = PlainName(manager);

                    // Keep every schedule row and attach it to the student account even when
                    // the source system used a student number instead of the account ID.
                    string group = FirstText(AnyStr(manager, "groupName"), AnyStr(manager, "group"), AnyStr(manager, "groupNo"), AnyStr(manager, "groupNumber"));

                    foreach (SchedRow scheduledRow in scheduledRows)
                    {
                        scheduledRow.ProjectManagerId = managerId;
                        if (String.IsNullOrWhiteSpace(scheduledRow.Author)) scheduledRow.Author = managerName;
                        // keep the group number after the schedule/manuscript is submitted too
                        if (group != "" && scheduledRow.Author.IndexOf("(" + group + ")", StringComparison.OrdinalIgnoreCase) < 0)
                            scheduledRow.Author = scheduledRow.Author.TrimEnd() + " (" + group + ")";
                        if (String.IsNullOrWhiteSpace(scheduledRow.Program)) scheduledRow.Program = program;
                        if (String.IsNullOrWhiteSpace(scheduledRow.Section)) scheduledRow.Section = section;
                        if (String.IsNullOrWhiteSpace(scheduledRow.Adviser)) scheduledRow.Adviser = adviser;
                    }

                    // a submitted manuscript that has no schedule row yet
                    foreach (BsonDocument manuscript in managerManuscripts)
                    {
                        string manuscriptId = DocId(manuscript);
                        int revision = RevisionNumber(manuscript);
                        string manuscriptType = revision == 2 ? "Re-defense" : "1st Defense";
                        bool alreadyListed = scheduledRows.Any(row =>
                            String.Equals(row.ManuscriptRecordId, manuscriptId, StringComparison.OrdinalIgnoreCase) ||
                            (managerManuscripts.Count == 1 && row.Type == manuscriptType));
                        if (alreadyListed) continue;

                        data.Schedules.Add(new SchedRow
                        {
                            Id = "roster-" + FirstText(Str(manuscript, "subsystem2Id"), managerId),
                            ProjectManagerId = managerId,
                            ManuscriptRecordId = manuscriptId,
                            Title = Str(manuscript, "title"),
                            Author = managerName + (group == "" ? "" : " (" + group + ")"),
                            Adviser = adviser,
                            Program = program,
                            Section = section,
                            Type = manuscriptType,
                            SubmittedAt = Stamp(manuscript, "submittedAt"),
                            SchoolYear = Stamp(manuscript, "submittedAt").HasValue
                                ? Subsystem1.Data.SchoolYear.Of(Stamp(manuscript, "submittedAt").Value)
                                : "",
                            Status = "to-submit",
                            HasSchedule = false,
                            HasManuscript = true,
                            Schedulable = subsystem2ById.ContainsKey(manuscriptId)
                        });
                    }

                    // a project manager who has not submitted anything yet: one "No manuscript" row
                    if (managerManuscripts.Count == 0 && scheduledRows.Count == 0)
                    {
                        data.Schedules.Add(new SchedRow
                        {
                            Id = "roster-" + managerId,
                            ProjectManagerId = managerId,
                            ManuscriptRecordId = "",
                            Title = "",
                            Author = managerName + (group == "" ? "" : " (" + group + ")"),
                            Adviser = adviser,
                            Program = program,
                            Section = section,
                            Type = "",
                            SubmittedAt = null,
                            SchoolYear = "",
                            Status = "",
                            HasSchedule = false,
                            HasManuscript = false,
                            Schedulable = false
                        });
                    }
                }

                // "To be submitted" first, then "Submitted", then project managers with no manuscript;
                // the most recently submitted manuscript comes first inside each group.
                data.Schedules = data.Schedules
                    .OrderBy(row => row.StatusLabel == "To be submitted" ? 0 : row.StatusLabel == "Submitted" ? 1 : 2)
                    .ThenByDescending(row => row.SubmittedAt.HasValue)
                    .ThenByDescending(row => row.SubmittedAt)
                    .ThenBy(row => row.Author, StringComparer.OrdinalIgnoreCase)
                    .ToList();
            }

            data.Defenses = data.Defenses
                .OrderBy(d => d.Status == "upcoming" ? 0 : d.Status == "ongoing" ? 1 : 2)
                .ThenBy(d => d.Date)
                .ThenBy(d => d.Start)
                .ToList();

            data.RoomBuildings = availableRooms
                .GroupBy(r => r.Name, StringComparer.OrdinalIgnoreCase)
                .ToDictionary(g => g.Key, g => g.First().Building ?? "", StringComparer.OrdinalIgnoreCase);
            data.RoomNames = availableRooms
                .Select(r => r.Name)
                .OrderBy(n => n, StringComparer.OrdinalIgnoreCase)
                .ToList();

            // Conflicts
            var byId = data.Schedules.ToDictionary(s => s.Id, s => s);
            var roomOf = docs.ToDictionary(d => DocId(d), d => Str(d, "roomName"));
            var buildingOf = docs.ToDictionary(d => DocId(d), d => Str(d, "buildingName"));

            foreach (BsonDocument c in CoDb.Conflicts().Find(new BsonDocument()).ToList())
            {
                SchedRow sr;
                string sid = Str(c, "scheduleId");
                if (!byId.TryGetValue(sid, out sr)) continue;

                string conflictRoom = roomOf.ContainsKey(sid) && roomOf[sid] != "" ? roomOf[sid] : "-";
                string conflictBuilding = buildingOf.ContainsKey(sid) ? buildingOf[sid] : "";
                if (String.IsNullOrWhiteSpace(conflictBuilding) && !data.RoomBuildings.TryGetValue(conflictRoom, out conflictBuilding))
                    conflictBuilding = "";

                var row = new ConflictRow
                {
                    Id = DocId(c),
                    ScheduleId = sid,
                    Title = sr.Title,
                    Program = sr.Program,
                    Section = sr.Section,
                    SchoolYear = sr.SchoolYear,
                    Room = conflictRoom,
                    Building = conflictBuilding,
                    Type = Str(c, "type"),
                    Description = Str(c, "description"),
                    DetectedAt = Stamp(c, "detectedAt") ?? now,
                    ResolvedAt = Stamp(c, "resolvedAt"),
                    Resolved = Str(c, "status") == "resolved"
                };

                BsonValue stepsValue;
                if (c.TryGetValue("steps", out stepsValue) &&
                    stepsValue != null &&
                    stepsValue.IsBsonArray)
                {
                    foreach (BsonValue step in stepsValue.AsBsonArray)
                    {
                        if (step.IsBsonDocument)
                        {
                            row.Steps.Add(new KeyValuePair<string, string>(
                                Str(step.AsBsonDocument, "title"),
                                Str(step.AsBsonDocument, "text")));
                        }
                    }
                }

                data.Conflicts.Add(row);
            }

            data.Conflicts = data.Conflicts
                .OrderBy(c => c.Resolved ? 1 : 0)
                .ThenByDescending(c => c.DetectedAt)
                .ToList();

            data.Recent = CoDb.Activity()
                .Find(new BsonDocument())
                .Sort(Builders<BsonDocument>.Sort.Descending("at"))
                .Limit(6)
                .ToList()
                .Select(a => new ActivityRow
                {
                    At = Stamp(a, "at") ?? now,
                    Text = Str(a, "text")
                })
                .ToList();

            // Names for the edit boxes.
            foreach (BsonDocument u in users ?? Users().Find(new BsonDocument()).ToList())
            {
                if (!IsActive(u) ||
                    Subsystem1.Areas.Admin.Controllers.AdminApiController.RoleKey(Str(u, "role")) != "panelist")
                    continue;

                data.FacultyNames.Add(PlainName(u));
            }

            data.FacultyNames.Sort(StringComparer.OrdinalIgnoreCase);

            return data;
        }

        private static string ScheduleManagerId(BsonDocument schedule, IDictionary<string, BsonDocument> manuscripts)
        {
            string managerId = Str(schedule, "projectManagerId");
            if (managerId != "") return managerId;
            BsonDocument manuscript;
            return manuscripts.TryGetValue(Str(schedule, "titleId"), out manuscript)
                ? Str(manuscript, "studentId")
                : Str(schedule, "titleId");
        }

        private static int ScheduleRevision(BsonDocument schedule, IDictionary<string, BsonDocument> manuscripts)
        {
            int revision;
            if (int.TryParse(AnyStr(schedule, "revisionNumber"), NumberStyles.Integer, CultureInfo.InvariantCulture, out revision) && revision > 0)
                return revision;
            BsonDocument manuscript;
            return manuscripts.TryGetValue(Str(schedule, "titleId"), out manuscript) ? RevisionNumber(manuscript) : 1;
        }

        private static int RevisionNumber(BsonDocument manuscript)
        {
            int revision;
            return int.TryParse(AnyStr(manuscript, "versionNumber"), NumberStyles.Integer, CultureInfo.InvariantCulture, out revision) && revision > 0
                ? revision
                : 1;
        }

        // "2026" -> "2026-2027"; "2026-2027" stays as it is
        private static string NormalizeSchoolYear(string value)
        {
            value = (value ?? "").Trim();
            int start;
            if (value.Length == 4 && int.TryParse(value, NumberStyles.Integer, CultureInfo.InvariantCulture, out start))
                return start + "-" + (start + 1);
            return value.Replace(" ", "").Replace("/", "-");
        }

        private static string FirstText(params string[] values)
        {
            return values.FirstOrDefault(value => !String.IsNullOrWhiteSpace(value)) ?? "";
        }

        private static bool RosterRecordBelongsToStudent(BsonDocument manuscript, string managerId, string studentNumber)
        {
            string recordStudentId = Str(manuscript, "studentId");
            if (managerId != "" && String.Equals(recordStudentId, managerId, StringComparison.OrdinalIgnoreCase))
                return true;

            string recordStudentNumber = Str(manuscript, "sourceStudentNumber");
            return studentNumber != "" && recordStudentNumber != "" &&
                String.Equals(recordStudentNumber.Trim(), studentNumber.Trim(), StringComparison.OrdinalIgnoreCase);
        }

        private static bool IsProjectManagerRosterAccount(BsonDocument user)
        {
            string role = Subsystem1.Areas.Admin.Controllers.AdminApiController.RoleKey(Str(user, "role"));
            if (role == "project-manager") return true;

            // Treat student enrollment details as authoritative too. Older and
            // manually created accounts may have a nonstandard/missing role or
            // signupSource even though they are valid students in a section.
            bool hasStudentNumber = FirstText(
                Str(user, "studentId"), Str(user, "studentID"), Str(user, "idNumber")).Length > 0;
            bool hasEnrollment = FirstText(
                Str(user, "program"), Str(user, "section"), Str(user, "classSection")).Length > 0;
            bool explicitlyStaff = role == "panelist" || role == "adviser" || role == "dean" ||
                                   role == "admin" || role == "capstone-coordinator" || role == "campus-director";
            if (explicitlyStaff) return false;

            string rawRole = Str(user, "role").Trim();
            bool studentRole = role.StartsWith("student", StringComparison.OrdinalIgnoreCase) ||
                               role.StartsWith("project-manager", StringComparison.OrdinalIgnoreCase);
            bool invitedSignup = String.Equals(Str(user, "signupSource"), "coordinator-invite", StringComparison.OrdinalIgnoreCase);
            return studentRole || invitedSignup || (hasStudentNumber && hasEnrollment);
        }

        private static string ResolveRosterAdviser(
            BsonDocument manager,
            IDictionary<string, BsonDocument> usersById,
            IEnumerable<BsonDocument> accountRequests,
            string managerId,
            string studentNumber)
        {
            string adviserReference = FirstText(
                AnyStr(manager, "adviserId"), AnyStr(manager, "advisorId"),
                AnyStr(manager, "adviser"), AnyStr(manager, "advisor"));

            BsonDocument adviserAccount;
            if (adviserReference != "")
            {
                adviserAccount = FindRosterUserByReference(adviserReference, usersById);
                if (adviserAccount != null) return PlainName(adviserAccount);
            }

            string email = Str(manager, "email");

            BsonDocument request = (accountRequests ?? Enumerable.Empty<BsonDocument>())
                .Where(item =>
                    String.Equals(AnyStr(item, "createdUserId"), managerId, StringComparison.OrdinalIgnoreCase) ||
                    (studentNumber != "" && String.Equals(FirstText(Str(item, "idNumber"), Str(item, "studentId")), studentNumber, StringComparison.OrdinalIgnoreCase)) ||
                    (email != "" && String.Equals(Str(item, "email"), email, StringComparison.OrdinalIgnoreCase)))
                .OrderByDescending(item => Stamp(item, "createdAt") ?? DateTime.MinValue)
                .FirstOrDefault();
            if (request != null)
            {
                string requestedAdviserId = FirstText(AnyStr(request, "adviserId"), AnyStr(request, "advisorId"));
                if (requestedAdviserId != "")
                {
                    adviserAccount = FindRosterUserByReference(requestedAdviserId, usersById);
                    if (adviserAccount != null) return PlainName(adviserAccount);
                }

                string requestedAdviserName = FirstText(Str(request, "adviserName"), Str(request, "advisorName"));
                if (requestedAdviserName != "") return requestedAdviserName;
            }

            // Older/imported student accounts sometimes store the adviser label
            // directly rather than a users._id reference.
            return FirstText(
                AnyStr(manager, "adviserName"), AnyStr(manager, "advisorName"),
                AnyStr(manager, "adviser"), AnyStr(manager, "advisor"));
        }

        private static BsonDocument FindRosterUserByReference(string reference, IDictionary<string, BsonDocument> usersById)
        {
            BsonDocument match;
            if (usersById.TryGetValue(reference, out match)) return match;

            return usersById.Values.FirstOrDefault(user =>
                new[] { "employeeId", "staffId", "facultyId", "idNumber", "studentId", "studentID", "username", "email" }
                    .Any(field => String.Equals(AnyStr(user, field), reference, StringComparison.OrdinalIgnoreCase)) ||
                String.Equals(PlainName(user), reference, StringComparison.OrdinalIgnoreCase));
        }

        // ------------------------------------------------------------------
        // One schedule, for the pop-ups
        // ------------------------------------------------------------------
        // Building of a schedule's room: saved on the schedule when it was generated, otherwise looked up from the room.
        internal static string BuildingOf(BsonDocument d, Dictionary<string, string> buildingOfRoom)
        {
            string saved = Str(d, "buildingName");
            if (saved != "") return saved;
            string name;
            return buildingOfRoom != null && buildingOfRoom.TryGetValue(Str(d, "roomId"), out name) ? name : "";
        }

        public static object Detail(string id)
        {
            ScheduleGenerator.RefreshPdfPanelMatching(id);
            ObjectId? oid = ParseId(id);
            BsonDocument d = oid.HasValue
                ? Schedules().Find(Builders<BsonDocument>.Filter.Eq("_id", oid.Value)).FirstOrDefault()
                : null;

            if (d == null) return null;

            string titleText = Str(d, "title");

            BsonDocument t = Subsystem2Manuscripts.LatestForSchedule(
                Str(d, "titleId"),
                Str(d, "projectManagerId"),
                titleText);

            string status = CoDb.CoStatus(d) ?? "submitted";

            string program = CoDb.ProgramCode(
                Str(d, "program") != "" ? Str(d, "program") : (t == null ? "" : Str(t, "program")));

            string section = Str(d, "section") != ""
                ? Str(d, "section")
                : (t == null ? "" : Str(t, "section"));

            string raw = CoDb.StatusOf(d);

            // Subsystem 2 persists panelist decisions separately from the shared
            // defense_schedules document. Load the responses once for this schedule
            // and match them to the assigned roster below.
            List<BsonDocument> subsystem2Responses = PanelistResponsesForSchedule(d);

            string problem = Str(d, "problem");
            if (raw == "declined" || raw == "rejected")
                problem = "Declined by the Dean";

            int? st = Minutes(d, "start");
            int? en = Minutes(d, "end");

            var panel = new List<object>();
            BsonValue panelValue;

            if (d.TryGetValue("panelists", out panelValue) &&
                panelValue != null &&
                panelValue.IsBsonArray)
            {
                int idx = 0;

                foreach (BsonValue p in panelValue.AsBsonArray)
                {
                    if (!p.IsBsonDocument) continue;

                    BsonDocument panelist = p.AsBsonDocument;
                    string match = Str(panelist, "match").ToLowerInvariant();

                    BsonValue percentValue;
                    double? percent = panelist.TryGetValue("percent", out percentValue) &&
                                      percentValue.IsNumeric
                        ? (double?)percentValue.ToDouble()
                        : null;

                    string role = Str(panelist, "role");
                    if (role != "Chairman" && role != "Member")
                        role = idx == 0 ? "Chairman" : "Member";

                    panel.Add(new
                    {
                        name = Str(panelist, "name"),
                        match = (match == "high" || match == "medium") ? match : "low",
                        percent = percent,
                        role = role,
                        status = PanelistDecision(d, panelist, subsystem2Responses),
                        responseReason = PanelistRejectionReason(d, panelist, subsystem2Responses)
                    });

                    idx++;
                }
            }

            string submitted = t != null && Stamp(t, "submittedAt").HasValue
                ? Stamp(t, "submittedAt").Value.ToString("MMM d, yyyy", CultureInfo.InvariantCulture)
                : "-";

            return new
            {
                id = DocId(d),
                subsystem2Id = t == null ? "" : Str(t, "subsystem2Id"),
                status = status,
                rawStatus = raw,
                editable = CoDb.IsEditable(d),
                title = Str(d, "title") != "" ? Str(d, "title") : (t == null ? "" : Str(t, "title")),
                student = Str(d, "manager") != "" ? Str(d, "manager") : (t == null ? "" : Str(t, "projectManager")),
                program = CoDb.ProgramFull(program) + (section != "" ? " · " + section : ""),
                adviser = Str(d, "adviser") != "" ? Str(d, "adviser") : (t == null ? "" : Str(t, "adviser")),
                dateSubmitted = submitted,
                problem = problem,
                keywords = string.Join(", ", CoDb.Keywords(d).Count > 0 ? CoDb.Keywords(d) : CoDb.Keywords(t)),
                keywordSource = Str(d, "keywordSource") != "" ? Str(d, "keywordSource") : "submission-metadata",
                manuscriptUrl = t == null ? "" : Str(t, "manuscriptUrl"),
                manuscriptFileName = t == null ? "" : Str(t, "fileName"),
                revisionCase = t != null && t.Contains("revisionCase") && t["revisionCase"].IsBsonDocument
                    ? BsonTypeMapper.MapToDotNetValue(t["revisionCase"])
                    : null,
                panelists = panel,
                date = Str(d, "date"),
                start = st.HasValue ? CoDb.Hhmm(st.Value) : "",
                end = en.HasValue ? CoDb.Hhmm(en.Value) : "",
                room = Str(d, "roomName")
            };
        }

        internal static string PanelistDecision(BsonDocument schedule, BsonDocument panelist)
        {
            return PanelistDecision(schedule, panelist, PanelistResponsesForSchedule(schedule));
        }

        internal static List<BsonDocument> PanelistResponsesForSchedule(BsonDocument schedule)
        {
            string scheduleId = DocId(schedule);
            if (String.IsNullOrWhiteSpace(scheduleId)) return new List<BsonDocument>();
            return CoDb.PanelistResponses()
                .Find(Builders<BsonDocument>.Filter.Eq("scheduleId", scheduleId))
                .ToList();
        }

        internal static string PanelistDecision(BsonDocument schedule, BsonDocument panelist, List<BsonDocument> subsystem2Responses)
        {
            BsonDocument external = FindSubsystem2Response(schedule, panelist, subsystem2Responses);
            if (external != null)
            {
                // A response only applies to the exact date, time, duration and room
                // the panelist reviewed. An edited schedule requires a fresh response.
                return ResponseMatchesSchedule(schedule, external) ? ReadPanelDecision(external) : "Pending";
            }

            string decision = ReadPanelDecision(panelist);
            if (decision != "Pending") return decision;

            string panelistId = FirstText(
                AnyStr(panelist, "userId"), AnyStr(panelist, "panelistId"), AnyStr(panelist, "id"));
            string panelistName = Str(panelist, "name");
            string[] responseArrays = { "panelistResponses", "panelistApprovals", "panelistDecisions", "responses" };

            foreach (string field in responseArrays)
            {
                BsonValue value;
                if (!schedule.TryGetValue(field, out value) || value == null || !value.IsBsonArray) continue;
                foreach (BsonValue item in value.AsBsonArray)
                {
                    if (!item.IsBsonDocument) continue;
                    BsonDocument response = item.AsBsonDocument;
                    string responseId = FirstText(
                        AnyStr(response, "userId"), AnyStr(response, "panelistId"), AnyStr(response, "id"));
                    string responseName = FirstText(Str(response, "name"), Str(response, "panelistName"));
                    bool samePanelist = panelistId != "" && String.Equals(panelistId, responseId, StringComparison.OrdinalIgnoreCase) ||
                                        panelistName != "" && String.Equals(panelistName, responseName, StringComparison.OrdinalIgnoreCase);
                    if (!samePanelist) continue;

                    decision = ReadPanelDecision(response);
                    if (decision != "Pending") return decision;
                }
            }

            return "Pending";
        }

        private static string PanelistRejectionReason(BsonDocument schedule, BsonDocument panelist, List<BsonDocument> subsystem2Responses)
        {
            BsonDocument response = FindSubsystem2Response(schedule, panelist, subsystem2Responses);
            return response != null && ResponseMatchesSchedule(schedule, response) && ReadPanelDecision(response) == "Rejected"
                ? FirstText(Str(response, "reason"), Str(response, "rejectionReason"))
                : "";
        }

        private static BsonDocument FindSubsystem2Response(BsonDocument schedule, BsonDocument panelist, List<BsonDocument> responses)
        {
            string panelistId = FirstText(AnyStr(panelist, "userId"), AnyStr(panelist, "userID"), AnyStr(panelist, "panelistId"), AnyStr(panelist, "id"));
            string panelistName = Str(panelist, "name");
            return responses
                .Where(response =>
                {
                    string responseId = AnyStr(response, "panelistId");
                    string responseName = FirstText(Str(response, "panelistName"), Str(response, "name"));
                    return (panelistId.Length > 0 && String.Equals(panelistId, responseId, StringComparison.OrdinalIgnoreCase)) ||
                           (panelistId.Length == 0 && panelistName.Length > 0 && String.Equals(panelistName, responseName, StringComparison.OrdinalIgnoreCase));
                })
                .OrderByDescending(response => Stamp(response, "respondedAt") ?? DateTime.MinValue)
                .FirstOrDefault();
        }

        private static bool ResponseMatchesSchedule(BsonDocument schedule, BsonDocument response)
        {
            DateTime? day = CoDb.ParseDay(Str(schedule, "date"));
            int? start = Minutes(schedule, "start");
            int? end = Minutes(schedule, "end");
            DateTime? respondedScheduleAt = Stamp(response, "scheduledAt");
            int? responseDuration = Minutes(response, "durationMinutes");
            string room = Str(schedule, "roomName");
            string responseRoom = Str(response, "location");
            if (!day.HasValue || !start.HasValue || !end.HasValue || !respondedScheduleAt.HasValue || end.Value <= start.Value || !responseDuration.HasValue)
                return false;

            // Stamp() normalizes BSON timestamps to Philippine local clock time,
            // matching the date/minute values stored by the coordinator.
            DateTime expectedLocal = day.Value.Date.AddMinutes(start.Value);
            return expectedLocal == respondedScheduleAt.Value &&
                   responseDuration.Value == end.Value - start.Value &&
                   String.Equals(room, responseRoom, StringComparison.OrdinalIgnoreCase);
        }

        private static string ReadPanelDecision(BsonDocument response)
        {
            string[] fields = { "decision", "response", "approvalStatus", "scheduleStatus", "status" };
            foreach (string field in fields)
            {
                string value = AnyStr(response, field).Trim().ToLowerInvariant();
                if (value == "accepted" || value == "approved" || value == "yes") return "Accepted";
                if (value == "rejected" || value == "declined" || value == "no") return "Rejected";
            }

            BsonValue accepted;
            if (response.TryGetValue("accepted", out accepted) && accepted != null && accepted.IsBoolean)
                return accepted.AsBoolean ? "Accepted" : "Rejected";
            return "Pending";
        }
    }

    // ----------------------------------------------------------------------
    // Notification drawer
    // ----------------------------------------------------------------------
    public class CoNotification
    {
        public string Id { get; set; }
        public string Type { get; set; }
        public string Title { get; set; }
        public string Text { get; set; }
        public DateTime CreatedAt { get; set; }
        public bool Read { get; set; }

        public string Icon
        {
            get
            {
                switch (Type)
                {
                    case "title": return "fa-file-import";
                    case "match": return "fa-sliders";
                    case "dean":
                        return Title.IndexOf("Declined", StringComparison.OrdinalIgnoreCase) >= 0
                            ? "fa-circle-xmark"
                            : "fa-circle-check";
                    case "review": return "fa-spinner";
                    case "cancel": return "fa-calendar-xmark";
                    default: return "fa-bell";
                }
            }
        }
    }

    public static class CoordinatorNotifications
    {
        private static bool indexed;

        private static void EnsureIndex()
        {
            if (indexed) return;

            try
            {
                CoDb.Notes().Indexes.CreateOne(new CreateIndexModel<BsonDocument>(
                    Builders<BsonDocument>.IndexKeys.Combine(
                        Builders<BsonDocument>.IndexKeys.Ascending("coordinatorId"),
                        Builders<BsonDocument>.IndexKeys.Ascending("key")),
                    new CreateIndexOptions<BsonDocument>
                    {
                        Unique = true,
                        PartialFilterExpression =
                            new BsonDocument("key", new BsonDocument("$exists", true))
                    }));

                indexed = true;
            }
            catch { }
        }

        private static void Remember(
            string me,
            string key,
            string type,
            string title,
            string text,
            DateTime createdUtc)
        {
            var filter = Builders<BsonDocument>.Filter;
            var update = Builders<BsonDocument>.Update;

            try
            {
                CoDb.Notes().UpdateOne(
                    filter.And(
                        filter.Eq("coordinatorId", me),
                        filter.Eq("key", key)),
                    update.Combine(
                        update.SetOnInsert("type", type),
                        update.SetOnInsert("title", title),
                        update.SetOnInsert("text", text),
                        update.SetOnInsert("read", false),
                        update.SetOnInsert("createdAt", createdUtc)),
                    new UpdateOptions { IsUpsert = true });
            }
            catch (MongoWriteException) { }
        }

        public static List<CoNotification> Load(BsonDocument me)
        {
            string myId = DocId(me);
            DateTime now = NowManila();
            EnsureIndex();

            // Existing student_titles notifications are left as-is.
            foreach (BsonDocument t in Titles().Find(new BsonDocument()).ToList())
            {
                DateTime? at = Stamp(t, "submittedAt");
                if (!at.HasValue || (now - at.Value).TotalDays > 30) continue;

                string section = Str(t, "section");
                Remember(
                    myId,
                    "title:" + DocId(t),
                    "title",
                    "Title Proposal Submitted",
                    "New capstone title submitted \"" + Str(t, "title") + "\"" +
                        (section != "" ? " (" + section + ")." : "."),
                    at.Value.AddHours(-8));
            }

            foreach (BsonDocument d in Schedules().Find(new BsonDocument()).ToList())
            {
                string raw = CoDb.StatusOf(d);
                string title = Str(d, "title");
                if (title == "") continue;

                DateTime? made = Stamp(d, "generatedAt") ?? Stamp(d, "createdAt");
                DateTime? changed = Stamp(d, "approvedAt") ??
                                    Stamp(d, "declinedAt") ??
                                    Stamp(d, "updatedAt") ??
                                    made;

                string key = DocId(d);

                if (raw == "generated" && made.HasValue && (now - made.Value).TotalDays <= 30)
                {
                    Remember(
                        myId, "match:" + key, "match", "Panel & Schedule Matched",
                        "New generated schedule for review: \"" + title + "\".",
                        made.Value.AddHours(-8));
                }
                else if (raw == "under-review" && made.HasValue && (now - made.Value).TotalDays <= 30)
                {
                    Remember(
                        myId, "review:" + key, "review", "Schedule Under Review",
                        "Conflict detected: \"" + title + "\" has been placed under review (" +
                            Str(d, "problem") + ").",
                        made.Value.AddHours(-8));
                }
                else if (raw == "approved" && changed.HasValue && (now - changed.Value).TotalDays <= 30)
                {
                    Remember(
                        myId, "dean-ok:" + key, "dean", "Dean Schedule Approved",
                        "The Dean approved the submitted defense schedule for \"" + title + "\".",
                        changed.Value.AddHours(-8));
                }
                else if ((raw == "declined" || raw == "rejected") &&
                         changed.HasValue && (now - changed.Value).TotalDays <= 30)
                {
                    Remember(
                        myId, "dean-no:" + key, "dean", "Dean Schedule Declined",
                        "The Dean declined the submitted defense schedule for \"" + title + "\".",
                        changed.Value.AddHours(-8));
                }
                else if ((raw == "cancelled" || raw == "canceled") &&
                         changed.HasValue && (now - changed.Value).TotalDays <= 30)
                {
                    Remember(
                        myId, "cancel:" + key, "cancel", "Schedule Cancellation",
                        "The defense of \"" + title + "\" was cancelled.",
                        changed.Value.AddHours(-8));
                }
            }

            return CoDb.Notes()
                .Find(Builders<BsonDocument>.Filter.Eq("coordinatorId", myId))
                .Sort(Builders<BsonDocument>.Sort.Descending("createdAt"))
                .Limit(40)
                .ToList()
                .Select(n =>
                {
                    BsonValue readValue;
                    bool read = n.TryGetValue("read", out readValue) &&
                                readValue != null &&
                                readValue.IsBoolean &&
                                readValue.AsBoolean;

                    return new CoNotification
                    {
                        Id = DocId(n),
                        Type = Str(n, "type"),
                        Title = Str(n, "title"),
                        Text = Str(n, "text"),
                        CreatedAt = Stamp(n, "createdAt") ?? now,
                        Read = read
                    };
                })
                .ToList();
        }

        public static void MarkRead(string myId, string id)
        {
            ObjectId? oid = ParseId(id);
            if (!oid.HasValue) return;

            var filter = Builders<BsonDocument>.Filter;
            CoDb.Notes().UpdateOne(
                filter.And(
                    filter.Eq("_id", oid.Value),
                    filter.Eq("coordinatorId", myId)),
                Builders<BsonDocument>.Update.Set("read", true));
        }
    }
}
