
const express = require("express");
const router = express.Router();

const {
  createCheckoutSession
} = require("../controllers/paymentController");

const authMiddleware = require("../middleware/auth");

// Paiement : utilisateur connecté
router.post(
  "/create-checkout-session",
  authMiddleware,
  createCheckoutSession
);

module.exports = router;
