using System;
using System.Collections.Generic;
using System.Linq;

namespace Subsystem1.Areas.Dean.Models
{
    public class DefenseScheduleItem
    {
        public string Id { get; set; }
        public string Manuscript { get; set; }
        public string Section { get; set; }      // e.g. "BSIT-4A"
        public string Author { get; set; }
        public string Adviser { get; set; }
        public string Type { get; set; }
        public string TypeClass { get { return Type == "Re-defense" ? "redefense" : "first-defense"; } }
        public DateTime Date { get; set; }
        public TimeSpan StartTime { get; set; }
        public TimeSpan EndTime { get; set; }
        public string Room { get; set; }
        public List<string> Panelists { get; set; } = new List<string>();
        public string Status { get; set; }       // Completed | Ongoing | Upcoming

        public string Program { get { return (Section ?? "").Split('-')[0]; } }
        public string TimeRange
        {
            get
            {
                return DateTime.Today.Add(StartTime).ToString("h:mmtt") + " - " + DateTime.Today.Add(EndTime).ToString("h:mmtt");
            }
        }
        public string StatusClass { get { return (Status ?? "").ToLower(); } }
        public string ProgramClass { get { return Program.ToLower(); } }
    }

    public class DefenseScheduleViewModel
    {
        public List<DefenseScheduleItem> Items { get; set; } = new List<DefenseScheduleItem>();

        // current filter values
        public string Search { get; set; }
        public string Program { get; set; } = "All";
        public string Status { get; set; } = "All";
        public string Adviser { get; set; } = "All";

        // dropdown options
        public List<string> Programs { get; set; } = new List<string>();
        public List<string> Statuses { get; set; } = new List<string> { "Completed", "Ongoing", "Upcoming" };
        public List<string> Advisers { get; set; } = new List<string>();
        public int Page { get; set; } = 1;
        public int PageSize { get; set; } = 8;
        public int Total { get; set; }
        public int PageCount { get { return Total == 0 ? 1 : (int)Math.Ceiling(Total / (double)PageSize); } }
    }
}
