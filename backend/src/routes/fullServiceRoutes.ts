import { Router, type Request, type Response } from "express";
import { authenticate } from "../middleware/auth";
import { requireSection } from "../middleware/permissions";
import { validateBody } from "../middleware/validate";
import { asyncHandler } from "../middleware/errorHandler";
import { uploadPhoto } from "../middleware/upload";
import { AppError } from "../utils/AppError";
import {
  createFullServiceSchema,
  fullServiceStageSchema,
  previewFullServiceSchema,
  updateFullServiceSchema,
} from "../utils/schemas";
import * as svc from "../services/fullServiceService";

// Full service records (Full Services page). Same access as the page
// itself: Admin and Manager — service advisors doing intake and handover.
const router = Router();
router.use(authenticate, requireSection("serviceCatalog", "view"));

const STAGES = new Set(["WAITING", "IN_PROGRESS", "QUALITY_CHECK", "READY", "COMPLETED", "ACTIVE"]);

router.get(
  "/",
  asyncHandler(async (req: Request, res: Response) => {
    const stage = typeof req.query.stage === "string" && STAGES.has(req.query.stage) ? req.query.stage : undefined;
    const search = typeof req.query.search === "string" && req.query.search.trim() ? req.query.search.trim() : undefined;
    res.json(await svc.listRecords({ stage: stage as never, search }));
  })
);

router.get(
  "/reminders",
  asyncHandler(async (req: Request, res: Response) => {
    const days = Math.min(365, Math.max(1, Number(req.query.days) || 30));
    res.json(await svc.upcomingReminders(days));
  })
);

router.get(
  "/rules",
  asyncHandler(async (_req: Request, res: Response) => {
    res.json({ oilIntervalKm: svc.OIL_INTERVAL_KM, usageRules: svc.USAGE_RULES });
  })
);

router.get(
  "/vehicle/:vehicleId/context",
  asyncHandler(async (req: Request, res: Response) => {
    res.json(await svc.vehicleContext(req.params.vehicleId));
  })
);

router.post(
  "/preview",
  validateBody(previewFullServiceSchema),
  asyncHandler(async (req: Request, res: Response) => {
    const { vehicleId, recordId, ...f } = req.body;
    res.json(await svc.previewForVehicle(vehicleId, f, recordId));
  })
);

router.post(
  "/upload-dashboard-photo",
  uploadPhoto.single("photo"),
  asyncHandler(async (req: Request, res: Response) => {
    if (!req.file) throw new AppError(400, "No photo uploaded");
    res.status(201).json({ url: `/uploads/photos/${req.file.filename}` });
  })
);

router.get(
  "/:id",
  asyncHandler(async (req: Request, res: Response) => {
    res.json(await svc.getRecord(req.params.id));
  })
);

router.post(
  "/",
  validateBody(createFullServiceSchema),
  asyncHandler(async (req: Request, res: Response) => {
    const userId = req.user?.type === "staff" ? req.user.sub : undefined;
    res.status(201).json(await svc.createRecord(req.body, userId));
  })
);

router.patch(
  "/:id",
  validateBody(updateFullServiceSchema),
  asyncHandler(async (req: Request, res: Response) => {
    const userId = req.user?.type === "staff" ? req.user.sub : undefined;
    res.json(await svc.updateRecord(req.params.id, req.body, userId));
  })
);

router.post(
  "/:id/stage",
  validateBody(fullServiceStageSchema),
  asyncHandler(async (req: Request, res: Response) => {
    const userId = req.user?.type === "staff" ? req.user.sub : undefined;
    res.json(await svc.setStage(req.params.id, req.body.stage, { sendReport: req.body.sendReport, userId }));
  })
);

router.get(
  "/:id/messages",
  asyncHandler(async (req: Request, res: Response) => {
    const r = await svc.getRecord(req.params.id);
    res.json({ report: svc.buildServiceReport(r), reminder: svc.buildReminder(r) });
  })
);

router.post(
  "/:id/sticker-printed",
  asyncHandler(async (req: Request, res: Response) => {
    res.json(await svc.markStickerPrinted(req.params.id));
  })
);

router.post(
  "/:id/send-report",
  asyncHandler(async (req: Request, res: Response) => {
    res.json({ status: await svc.sendServiceReport(req.params.id) });
  })
);

router.post(
  "/:id/send-reminder",
  asyncHandler(async (req: Request, res: Response) => {
    res.json({ status: await svc.sendReminder(req.params.id) });
  })
);

router.delete(
  "/:id",
  asyncHandler(async (req: Request, res: Response) => {
    await svc.deleteRecord(req.params.id);
    res.status(204).end();
  })
);

export default router;
