using System.Web.Mvc;
using Subsystem1.Areas.CapstoneCoordinator.Models;

namespace Subsystem1.Areas.CapstoneCoordinator.Controllers
{
    public class ScheduleManagementController : CoordinatorControllerBase
    {
        public ActionResult schedulemanagement()
        {
            // Schedule creation is deferred until a coordinator opens a manuscript row.
            // Avoid solving every pending defense before displaying this list.
            CoordinatorData data = CoordinatorData.Load(false, onlySubsystem2: true);
            return View(data);
        }
    }
}
