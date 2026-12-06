using System.Web.Mvc;

namespace Subsystem1.Areas.Admin.Controllers
{
    // View-only copy of the Campus Director Room Management page for the Admin. Signed-in check is done by AdminAuthorize.
    public class RoomManagementController : Controller
    {
        public ActionResult roommanagement()
        {
            Response.Cache.SetCacheability(System.Web.HttpCacheability.NoCache);
            Response.Cache.SetNoStore();
            return View();
        }
    }
}
