import { Router } from "express";
import * as controller from "../controllers/reportController";
import { authenticate, requireRole } from "../middleware/auth";
import { requireSection } from "../middleware/permissions";
import { asyncHandler } from "../middleware/errorHandler";
import { validateBody } from "../middleware/validate";
import { dailyReportSettingsSchema } from "../utils/schemas";

const router = Router();
// The Reports page (revenue/top-services/technicians/bay-utilization/
// repeat-customers/daily summary) is its own admin + manager screen, not
// one of the permissions matrix's sections — stays an explicit rule.
const viewReports = requireRole(["ADMIN", "MANAGER"]);
// Changing report settings / sending the daily summary is work — admin only.
const adminOnly = requireRole(["ADMIN"]);
const opsDashboard = requireSection("opsDashboard", "view");

router.use(authenticate);

router.get("/revenue", viewReports, asyncHandler(controller.revenue));
router.get("/top-services", viewReports, asyncHandler(controller.topServices));
router.get("/technicians", viewReports, asyncHandler(controller.technicians));
router.get("/bay-utilization", viewReports, asyncHandler(controller.bayUtilization));
router.get("/repeat-customers", viewReports, asyncHandler(controller.repeatCustomers));
router.get("/summary", viewReports, asyncHandler(controller.reportSummary));
router.get("/daily-settings", viewReports, asyncHandler(controller.dailySettings));
router.put("/daily-settings", adminOnly, validateBody(dailyReportSettingsSchema), asyncHandler(controller.saveDailySettings));
router.get("/daily-summary/preview", viewReports, asyncHandler(controller.dailyPreview));
router.post("/daily-summary/send", adminOnly, asyncHandler(controller.dailySendNow));

// These three back the Phase H Ops Dashboard, so they're gated by that
// section instead.
router.get("/profit", opsDashboard, asyncHandler(controller.profit));
router.get("/satisfaction", opsDashboard, asyncHandler(controller.satisfaction));
router.get("/satisfaction-alerts", opsDashboard, asyncHandler(controller.satisfactionAlerts));

// Income dashboard on the Invoices & Payments page — same audience as that
// page itself.
router.get("/income", requireSection("invoicesPayments", "view"), asyncHandler(controller.income));

export default router;
