const router = require("express").Router();
const auth = require("../middleware/auth");
const admin = require("../middleware/isAdmin");
const c = require("../controllers/reservationController");

router.post("/", auth, c.create);

router.get("/plan/:concertId", c.seatPlan);

router.get("/mine", auth, c.mine);

router.put("/:id/cancel", auth, c.cancel);

router.get("/verifier/:code", auth, admin, c.verifierBillet);

module.exports = router;