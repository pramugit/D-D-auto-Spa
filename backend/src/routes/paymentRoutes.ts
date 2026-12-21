import { Router } from "express";
import * as controller from "../controllers/invoiceController";
import { authenticate, requireRole } from "../middleware/auth";
import { validateBody } from "../middleware/validate";
import { verifyPaymentSchema } from "../utils/schemas";
import { asyncHandler } from "../middleware/errorHandler";

const router = Router();

router.use(authenticate);
// Verifying a bank transfer is part of Invoices & Payments — reception has
// full access to that section, so they can verify too. Manager is view-only.
router.patch(
  "/:id/verify",
  requireRole(["ADMIN", "RECEPTIONIST"]),
  validateBody(verifyPaymentSchema),
  asyncHandler(controller.verifyPayment)
);

export default router;
