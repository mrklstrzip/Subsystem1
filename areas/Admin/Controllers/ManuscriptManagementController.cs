using System.Web.Mvc;
using Subsystem1.Areas.CapstoneCoordinator.Models;

namespace Subsystem1.Areas.Admin.Controllers
{
    // View-only copy of the Capstone Coordinator Manuscript Management page for the Admin.
    // Load(false, ...) only reads: no schedules are generated from here. Signed-in check is done by AdminAuthorize.
    public class ManuscriptManagementController : Controller
    {
        public ActionResult manuscriptmanagement()
        {
            Response.Cache.SetCacheability(System.Web.HttpCacheability.NoCache);
            Response.Cache.SetNoStore();
            return View(CoordinatorData.Load(false, onlySubsystem2: true));
        }
    }
}
