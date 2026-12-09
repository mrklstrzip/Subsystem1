using System.Web.Mvc;
using Subsystem1.Areas.CapstoneCoordinator.Models;
using System;
using System.Linq;

namespace Subsystem1.Areas.CapstoneCoordinator.Controllers
{
    public class ClearedSubmissionsController : CoordinatorControllerBase
    {
        public ActionResult Index(string q, string program, string section, string status, string adviser, int? year, string sort, bool showArchived = false, int page = 1)
        {
            var items = Subsystem3Clearances.ReadCompleted()
                .Concat(Subsystem3Clearances.ReadCleared())
                .GroupBy(item => item.Id, StringComparer.OrdinalIgnoreCase)
                .Select(group => group.First())
                .ToList();
            var allItems = items.ToList();
            showArchived = showArchived || String.Equals(status, "Archived", StringComparison.OrdinalIgnoreCase);
            ViewBag.Query = q ?? "";
            ViewBag.Program = program ?? "";
            ViewBag.Section = section ?? "";
            ViewBag.Status = status ?? "";
            ViewBag.Adviser = adviser ?? "";
            ViewBag.Year = year;
            ViewBag.Sort = String.IsNullOrWhiteSpace(sort) ? "recent" : sort;
            ViewBag.ShowArchived = showArchived;
            ViewBag.ArchivedCount = allItems.Count(item => item.IsArchived);
            ViewBag.Programs = allItems.Select(item => item.Program).Where(value => !String.IsNullOrWhiteSpace(value)).Distinct(StringComparer.OrdinalIgnoreCase).OrderBy(value => value).ToList();
            ViewBag.Sections = allItems.Select(SectionOf).Where(value => !String.IsNullOrWhiteSpace(value)).Distinct(StringComparer.OrdinalIgnoreCase).OrderBy(value => value).ToList();
            ViewBag.Advisers = allItems.Select(item => item.Adviser).Where(value => !String.IsNullOrWhiteSpace(value)).Distinct(StringComparer.OrdinalIgnoreCase).OrderBy(value => value).ToList();
            ViewBag.Statuses = allItems.Select(StatusOf).Distinct(StringComparer.OrdinalIgnoreCase).OrderBy(value => value).ToList();
            ViewBag.Years = allItems.Select(item => (item.FiledAt ?? item.DisseminatedAt)?.Year).Where(value => value.HasValue).Select(value => value.Value).Distinct().OrderByDescending(value => value).ToList();
            if (!showArchived) items = items.Where(item => !item.IsArchived).ToList();
            if (!String.IsNullOrWhiteSpace(q))
            {
                string term = q.Trim();
                items = items.Where(item => Contains(item.Title, term) || Contains(item.Authors, term) || Contains(item.Adviser, term) ||
                    Contains(item.Program, term) || Contains(item.Section, term) || Contains(item.ClearanceGroup, term) ||
                    Contains(item.ApprovedManuscriptName, term) || Contains(item.ClearanceReference, term) ||
                    (item.Keywords != null && item.Keywords.Any(keyword => Contains(keyword, term)))).ToList();
            }
            if (!String.IsNullOrWhiteSpace(section)) items = items.Where(item => String.Equals(SectionOf(item), section, StringComparison.OrdinalIgnoreCase)).ToList();
            if (!String.IsNullOrWhiteSpace(program)) items = items.Where(item => String.Equals(item.Program, program, StringComparison.OrdinalIgnoreCase)).ToList();
            if (!String.IsNullOrWhiteSpace(status)) items = items.Where(item => String.Equals(StatusOf(item), status, StringComparison.OrdinalIgnoreCase)).ToList();
            if (!String.IsNullOrWhiteSpace(adviser)) items = items.Where(item => String.Equals(item.Adviser, adviser, StringComparison.OrdinalIgnoreCase)).ToList();
            if (year.HasValue) items = items.Where(item => (item.FiledAt ?? item.DisseminatedAt)?.Year == year.Value).ToList();
            if (sort == "oldest") items = items.OrderBy(item => item.FiledAt ?? item.DisseminatedAt).ToList();
            else if (sort == "title") items = items.OrderBy(item => item.Title, StringComparer.OrdinalIgnoreCase).ToList();
            else items = items.OrderByDescending(item => item.FiledAt ?? item.DisseminatedAt).ToList();
            const int pageSize = 8;
            int total = items.Count;
            int pageCount = total == 0 ? 1 : (int)Math.Ceiling(total / (double)pageSize);
            page = Math.Max(1, Math.Min(page, pageCount));
            ViewBag.Page = page;
            ViewBag.PageSize = pageSize;
            ViewBag.Total = total;
            ViewBag.PageCount = pageCount;
            return View(items.Skip((page - 1) * pageSize).Take(pageSize).ToList());
        }

        // "BSIT 4D": the program and section together, the same way the Section column shows it
        internal static string SectionOf(ClearedSubmission item)
        {
            // use the section as written ("SBCS-4B"), add the program only when it is just "4B"
            string sec = (item.Section ?? "").Trim(), prog = (item.Program ?? "").Trim();
            if (sec == "") return prog;
            return System.Text.RegularExpressions.Regex.IsMatch(sec, "^[A-Za-z]{2,}") || prog == "" ? sec : prog + "-" + sec;
        }

        public ActionResult ViewManuscript(string id)
        {
            var item = FindCompleted(id);
            if (item == null) return HttpNotFound();
            ViewBag.Title = item.Title;
            return View("ViewManuscript", item);
        }

        [HttpGet]
        public ActionResult Manuscript(string id)
        {
            var item = FindCompleted(id);
            if (item == null) return HttpNotFound();
            if (String.IsNullOrWhiteSpace(item.ApprovedManuscriptName) ||
                !item.ApprovedManuscriptName.EndsWith(".pdf", StringComparison.OrdinalIgnoreCase))
                return new HttpStatusCodeResult(415, "The approved Subsystem 3 file is not a PDF.");

            try
            {
                byte[] bytes = Subsystem3Clearances.ReadApprovedManuscript(item);
                if (bytes == null) return new HttpStatusCodeResult(404, "The approved Subsystem 3 manuscript is unavailable or failed integrity verification.");
                Response.Cache.SetCacheability(System.Web.HttpCacheability.NoCache);
                Response.Cache.SetNoStore();
                Response.ContentType = "application/pdf";
                Response.AddHeader("Content-Disposition", "inline; filename=manuscript.pdf");
                Response.AddHeader("X-Content-Type-Options", "nosniff");
                return File(bytes, "application/pdf");
            }
            catch
            {
                return new HttpStatusCodeResult(502, "Subsystem 3 file storage could not provide this manuscript.");
            }
        }

        private static ClearedSubmission FindCompleted(string id)
        {
            return Subsystem3Clearances.ReadCompleted().Concat(Subsystem3Clearances.ReadCleared()).FirstOrDefault(item =>
                String.Equals(item.Id, id, StringComparison.OrdinalIgnoreCase));
        }

        private static string StatusOf(ClearedSubmission item)
        {
            if (item.IsArchived) return "Archived";
            if (item.IsHistorical || String.Equals(item.Status, "Historical", StringComparison.OrdinalIgnoreCase)) return "Historical";
            return item.IsFiledImport || String.Equals(item.Status, "Filed", StringComparison.OrdinalIgnoreCase) ? "Filed" : "Disseminated";
        }

        private static bool Contains(string value, string term)
        {
            return !String.IsNullOrEmpty(value) && value.IndexOf(term, StringComparison.OrdinalIgnoreCase) >= 0;
        }
    }
}
