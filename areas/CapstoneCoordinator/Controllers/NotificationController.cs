using System.Web.Mvc;
using Subsystem1.Areas.CapstoneCoordinator.Models;

namespace Subsystem1.Areas.CapstoneCoordinator.Controllers
{
    // Returns notification markup asynchronously so the hidden drawer does not delay page rendering.
    public class NotificationController : CoordinatorControllerBase
    {
        [HttpGet]
        public ActionResult items()
        {
            return PartialView("_NotificationItems", CoordinatorNotifications.Load(Me));
        }
    }
}
