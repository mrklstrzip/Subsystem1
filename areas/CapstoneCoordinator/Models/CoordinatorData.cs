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
        // false for a submitted manuscript whose version cannot be scheduled yet (no defense schedule can be made for it)
        public bool Schedulable { get; set; }

        public string Badge { get { return CoDb.SectionLabel(Section, Program); } }
        public string BadgeClass { get { return CoDb.BadgeClass(Program); } }
        public string StatusLabel
        {
            get
            {
                return Status == "under-review" ? "Under Review"
                    : Status == "submitted" ? "Submitted to Dean"
                    : Status == "to-submit" ? "Not sent to Dean"
                    : "—";
            }
        }
        public string DateText
        {
            get
            {
                return Date.HasValue
                    ? Date.Value.ToString("MM-dd-yy", CultureInfo.InvariantCulture)
                    : "-------";
            }
        }

        // Manuscript Management: the day the student submitted the manuscript
        public string SubmittedText
        {
            get
            {
                return SubmittedAt.HasValue
                    ? SubmittedAt.Value.ToString("MM-dd-yy", CultureInfo.InvariantCulture)
                    : "-------";
            }
        }

        // Manuscript Management: one status for the whole row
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
            var buildingOfRoom = PlanContext.BuildingNamesByRoom();

            List<BsonDocument> docs = Schedules().Find(new BsonDocument()).ToList();

            List<BsonDocument> subsystem2Manuscripts = onlySubsystem2
                ? Subsystem2Manuscripts.SchedulingTitles()
                : new List<BsonDocument>();
            List<BsonDocument> rosterManuscripts = onlySubsystem2
                ? Subsystem2Manuscripts.RosterTitles()
                : new List<BsonDocument>();
            var subsystem2ById = subsystem2Manuscripts
                .Where(manuscript => DocId(manuscript) != "")
                .GroupBy(DocId, StringComparer.OrdinalIgnoreCase)
                .ToDictionary(group => group.Key, group => group.First(), StringComparer.OrdinalIgnoreCase);
            if (onlySubsystem2)
            {
                docs = docs.Where(d => subsystem2ById.ContainsKey(Str(d, "titleId")))
                    .GroupBy(d => ScheduleManagerId(d, subsystem2ById), StringComparer.OrdinalIgnoreCase)
                    .Select(group => group
                        .OrderByDescending(d => ScheduleRevision(d, subsystem2ById))
                        .ThenByDescending(d => Stamp(d, "updatedAt") ?? Stamp(d, "createdAt") ?? DateTime.MinValue)
                        .First())
                    .ToList();
            }

            var revisionNumbers = new Dictionary<string, int>(StringComparer.OrdinalIgnoreCase);
            var submissionDates = new Dictionary<string, DateTime>(StringComparer.OrdinalIgnoreCase);
            foreach (var source in subsystem2ById)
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
                        Program = program,
                        Section = section,
                        Type = revision == 2 ? "Re-defense" : "1st Defense",
                        SubmittedAt = submissionDate,
                        SchoolYear = Str(d, "schoolYear") != "" ? Str(d, "schoolYear")
                            : Str(d, "academicYear") != "" ? Str(d, "academicYear")
                            : day.HasValue ? day.Value.Year.ToString(CultureInfo.InvariantCulture) : "",
                        Date = day,
                        Status = status,
                        HasSchedule = true,
                        Schedulable = true,
                        HasManuscript = true,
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
                List<BsonDocument> users = Users().Find(new BsonDocument()).ToList();
                var usersById = users.ToDictionary(DocId, StringComparer.OrdinalIgnoreCase);

                foreach (BsonDocument manager in users.Where(user => IsActive(user) &&
                    Subsystem1.Areas.Admin.Controllers.AdminApiController.RoleKey(Str(user, "role")) == "project-manager"))
                {
                    string managerId = DocId(manager);
                    string studentNumber = FirstText(
                        Str(manager, "studentId"),
                        Str(manager, "studentID"),
                        Str(manager, "idNumber"));
                    BsonDocument manuscript = rosterManuscripts
                        .Where(item => RosterRecordBelongsToStudent(item, managerId, studentNumber))
                        .OrderByDescending(item => RevisionNumber(item))
                        .ThenByDescending(item => Stamp(item, "submittedAt") ?? DateTime.MinValue)
                        .FirstOrDefault();

                    SchedRow scheduledRow = data.Schedules.FirstOrDefault(row =>
                        String.Equals(row.ProjectManagerId, managerId, StringComparison.OrdinalIgnoreCase) ||
                        (manuscript != null && String.Equals(row.ManuscriptRecordId, DocId(manuscript), StringComparison.OrdinalIgnoreCase)));

                    string adviser = "";
                    BsonDocument adviserAccount;
                    if (usersById.TryGetValue(Str(manager, "adviserId"), out adviserAccount))
                        adviser = PlainName(adviserAccount);

                    string program = CoDb.ProgramCode(Str(manager, "program"));
                    string section = Str(manager, "section");
                    string managerName = PlainName(manager);
                    if (scheduledRow != null)
                    {
                        // Keep the schedule row and attach it to the student account even when
                        // the source system used a student number instead of the account ID.
                        scheduledRow.ProjectManagerId = managerId;
                        if (String.IsNullOrWhiteSpace(scheduledRow.Author)) scheduledRow.Author = managerName;
                        if (String.IsNullOrWhiteSpace(scheduledRow.Program)) scheduledRow.Program = program;
                        if (String.IsNullOrWhiteSpace(scheduledRow.Section)) scheduledRow.Section = section;
                        if (String.IsNullOrWhiteSpace(scheduledRow.Adviser)) scheduledRow.Adviser = adviser;
                        continue;
                    }

                    string group = FirstText(AnyStr(manager, "groupName"), AnyStr(manager, "group"), AnyStr(manager, "groupNo"), AnyStr(manager, "groupNumber"));

                    int revision = manuscript == null ? 0 : RevisionNumber(manuscript);
                    data.Schedules.Add(new SchedRow
                    {
                        Id = "roster-" + FirstText(manuscript == null ? "" : Str(manuscript, "subsystem2Id"), managerId),
                        ProjectManagerId = managerId,
                        ManuscriptRecordId = manuscript == null ? "" : DocId(manuscript),
                        Title = manuscript == null ? "" : Str(manuscript, "title"),
                        Author = managerName + (group == "" ? "" : " (" + group + ")"),
                        Adviser = adviser,
                        Program = program,
                        Section = section,
                        Type = revision == 2 ? "Re-defense" : manuscript == null ? "" : "1st Defense",
                        SubmittedAt = manuscript == null ? (DateTime?)null : Stamp(manuscript, "submittedAt"),
                        SchoolYear = manuscript == null || !Stamp(manuscript, "submittedAt").HasValue
                            ? ""
                            : Stamp(manuscript, "submittedAt").Value.Year.ToString(CultureInfo.InvariantCulture),
                        Status = manuscript == null ? "" : "to-submit",
                        HasSchedule = false,
                        HasManuscript = manuscript != null,
                        Schedulable = manuscript != null && subsystem2ById.ContainsKey(DocId(manuscript))
                    });
                }

                data.Schedules = data.Schedules
                    .OrderByDescending(row => row.SubmittedAt.HasValue)
                    .ThenByDescending(row => row.SubmittedAt)
                    .ThenBy(row => row.Author, StringComparer.OrdinalIgnoreCase)
                    .ToList();
            }

            // Ongoing first, then Upcoming (soonest first), then Completed (latest first)
            data.Defenses = data.Defenses
                .OrderBy(d => d.Status == "ongoing" ? 0 : d.Status == "upcoming" ? 1 : 2)
                .ThenBy(d => d.Status == "completed"
                    ? -d.Date.AddMinutes(d.Start).Ticks
                    : d.Date.AddMinutes(d.Start).Ticks)
                .ToList();

            var ctx = PlanContext.Load();
            data.RoomBuildings = ctx.Rooms
                .GroupBy(r => r.Name, StringComparer.OrdinalIgnoreCase)
                .ToDictionary(g => g.Key, g => g.First().Building ?? "", StringComparer.OrdinalIgnoreCase);
            data.RoomNames = ctx.Rooms
                .Select(r => r.Name)
                .OrderBy(n => n, StringComparer.OrdinalIgnoreCase)
                .ToList();

            // Every schedule marked Under Review must have an open case in the Under Review tab.
            // A schedule without one (older data, or a case that was removed) gets its case created here.
            if (generate)
            {
                try
                {
                    var haveCase = new HashSet<string>(
                        CoDb.Conflicts().Find(new BsonDocument()).ToList().Select(c => Str(c, "scheduleId")),
                        StringComparer.OrdinalIgnoreCase);
                    foreach (BsonDocument d in docs)
                    {
                        if (CoDb.StatusOf(d) != "under-review" || haveCase.Contains(DocId(d))) continue;
                        string problem = Str(d, "problem");
                        CoDb.Conflicts().InsertOne(new BsonDocument
                        {
                            { "scheduleId", DocId(d) },
                            { "titleId", Str(d, "titleId") },
                            { "type", problem != "" ? problem : "Needs Review" },
                            { "description", problem != "" ? problem : "This schedule was marked for review." },
                            { "steps", new BsonArray() },
                            { "status", "in-progress" },
                            { "detectedAt", Stamp(d, "generatedAt") ?? Stamp(d, "createdAt") ?? DateTime.UtcNow },
                            { "resolvedAt", BsonNull.Value }
                        });
                    }
                }
                catch { /* the page still loads; the next load tries again */ }
            }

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
            foreach (BsonDocument u in Users().Find(new BsonDocument()).ToList())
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
                        role = role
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

            // Archive: a notification older than 30 days is removed on its own
            DateTime archiveBefore = DateTime.UtcNow.AddDays(-30);
            try { CoDb.Notes().DeleteMany(Builders<BsonDocument>.Filter.Lt("createdAt", archiveBefore)); } catch { }

            // Titles: every manuscript a project manager submitted (plus any older student_titles), last 30 days
            var titleSources = new List<BsonDocument>();
            try { titleSources.AddRange(Subsystem2Manuscripts.RosterTitles()); } catch { }
            try { titleSources.AddRange(Titles().Find(new BsonDocument()).ToList()); } catch { }
            foreach (BsonDocument t in titleSources)
            {
                DateTime? at = Stamp(t, "submittedAt");
                if (!at.HasValue || (now - at.Value).TotalDays > 30) continue;

                string section = Str(t, "section");
                string who = Str(t, "projectManager");
                Remember(
                    myId,
                    "title:" + DocId(t),
                    "title",
                    "Manuscript Submitted",
                    (who != "" ? who + " submitted " : "A new manuscript was submitted: ") + "\"" + Str(t, "title") + "\"" +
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
                else if (raw == "under-review" && changed.HasValue && (now - changed.Value).TotalDays <= 30)
                {
                    string problem = Str(d, "problem");
                    Remember(
                        myId, "review:" + key, "review", "Schedule Under Review",
                        "\"" + title + "\" needs your review" + (problem != "" ? ": " + problem : ".") +
                            (problem != "" && !problem.EndsWith(".") ? "." : ""),
                        changed.Value.AddHours(-8));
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
            }

            // Review: every conflict that is still under review (the Conflict Result page)
            var scheduleTitles = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase);
            foreach (BsonDocument sd in Schedules().Find(new BsonDocument()).ToList())
                scheduleTitles[DocId(sd)] = Str(sd, "title");
            foreach (BsonDocument c in CoDb.Conflicts().Find(new BsonDocument()).ToList())
            {
                if (Str(c, "status") == "resolved") continue;
                string cTitle;
                if (!scheduleTitles.TryGetValue(Str(c, "scheduleId"), out cTitle) || cTitle == "") continue;
                DateTime? found = Stamp(c, "detectedAt");
                if (found.HasValue && (now - found.Value).TotalDays > 30) continue;   // archived: do not bring it back
                string what = Str(c, "type");
                string detail = Str(c, "description");
                Remember(
                    myId, "conflict:" + DocId(c), "review", "Under Review: " + (what != "" ? what : "Schedule Conflict"),
                    "\"" + cTitle + "\" is under review" + (detail != "" ? ": " + detail : ".") +
                        (detail != "" && !detail.EndsWith(".") ? "." : ""),
                    (found ?? now).AddHours(-8));
            }

            return CoDb.Notes()
                .Find(Builders<BsonDocument>.Filter.And(
                    Builders<BsonDocument>.Filter.Eq("coordinatorId", myId),
                    Builders<BsonDocument>.Filter.Ne("type", "cancel"),
                    Builders<BsonDocument>.Filter.Gte("createdAt", archiveBefore)))
                .Sort(Builders<BsonDocument>.Sort.Descending("createdAt"))
                .Limit(100)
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
