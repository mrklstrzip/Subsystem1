using System;
using System.Collections.Generic;

namespace Subsystem1.Areas.Dean.Models
{
    public class ScheduleListItem
    {
        public string Id { get; set; }
        public string Title { get; set; }
        public string Section { get; set; }   // e.g. "BSCS-4A"
        public string Program { get; set; }   // e.g. "BSCS"
        public string ProjectManager { get; set; }
        public string Adviser { get; set; }
        public string Type { get; set; }
        public string TypeClass { get { return Type == "Re-defense" ? "redefense" : "first-defense"; } }
        public DateTime Date { get; set; }
        public bool HasDate { get; set; }
        public DateTime Generated { get; set; }      // when the Coordinator generated the schedule
        public bool HasGenerated { get; set; }
        public string Time { get; set; }
        public string Room { get; set; }
        public string Status { get; set; }    // "To Approve" | "Approved" | "Rejected"
    }

    public class PanelistVM
    {
        public string Name { get; set; }
        public string Expertise { get; set; } // High | Medium | Low
        public double? Percent { get; set; }  // exact expertise match, e.g. 66.7
        public string Role { get; set; }      // Chairman | Member
    }

    public class ScheduleDetailsVM
    {
        public string Id { get; set; }
        public string ProjectTitle { get; set; }
        public string DateSubmitted { get; set; }
        public string Status { get; set; }
        public string Student { get; set; }
        public string ProgramSection { get; set; }
        public string Adviser { get; set; }
        public string Abstract { get; set; }
        public string Keywords { get; set; }
        public string KeywordSource { get; set; }
        public bool HasManuscriptPdf { get; set; }
        public List<PanelistVM> Panelists { get; set; }
        public string Time { get; set; }
        public string DefenseDate { get; set; }
        public string Building { get; set; }
        public string Room { get; set; }
        public string RejectReason { get; set; }   // only when the Dean rejected it
    }

    public sealed class DeanManuscriptFile
    {
        public string Url { get; set; }
        public string FileName { get; set; }
    }
}
