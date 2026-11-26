/*require("dotenv").config();
const express = require("express");
const cors = require("cors");
const mongoose = require("mongoose");
const connectDB = require("./config/db");
const openapi = require("./openapi");
const paymentRoutes = require("./routes/paymentRoutes");
const paymentController = require("./controllers/paymentController");


const app = express();
app.use(cors());
app.use(express.json({ limit: "30mb" }));

app.post(
  "/api/payments/webhook",
  express.raw({ type: "application/json" }),
  paymentController.webhook
);

// Middleware JSON normal
app.use(express.json());
app.use("/api/payments", paymentRoutes);


app.get("/", (req, res) => res.redirect("/api-docs"));
app.get("/health", (req, res) => {
  const mongoConnected = mongoose.connection.readyState === 1;
  res.status(mongoConnected ? 200 : 503).json({
    status: mongoConnected ? "ok" : "degraded",
    mongodb: mongoConnected ? "connected" : "disconnected",
  });
});
app.get("/openapi.json", (req, res) => res.json(openapi));
app.get("/api-docs", (req, res) => {
  res.type("html").send(`<!doctype html>
<html lang="fr">
  <head>
    <meta charset="utf-8">
    <title>Concert Ticket API - Swagger</title>
    <link rel="stylesheet" href="https://unpkg.com/swagger-ui-dist@5/swagger-ui.css">
  </head>
  <body>
    <div id="swagger-ui"></div>
    <script src="https://unpkg.com/swagger-ui-dist@5/swagger-ui-bundle.js"></script>
    <script>window.ui = SwaggerUIBundle({ url: "/openapi.json", dom_id: "#swagger-ui" });</script>
  </body>
</html>`);
});
app.use("/api/auth", require("./routes/authRoutes"));
app.use("/api/concert", require("./routes/concertRoutes"));
app.use("/api/categories", require("./routes/categoryRoutes"));
app.use("/api/reservations", require("./routes/reservationRoutes"));
app.use("/api/admin", require("./routes/adminRoutes"));

app.use((err, req, res, next) => {
  console.error(err);
  res.status(500).json({ message: "Erreur serveur" });
});

const PORT = process.env.PORT || 5000;
connectDB().then(() => app.listen(PORT, () => console.log("Serveur sur le port " + PORT)));*/




require("dotenv").config();

const express = require("express");
const cors = require("cors");
const mongoose = require("mongoose");
const connectDB = require("./config/db");
const openapi = require("./openapi");

const paymentRoutes = require("./routes/paymentRoutes");
const paymentController = require("./controllers/paymentController");

const app = express();

// ============================================
// CORS
// ============================================

app.use(cors());

// ============================================
// WEBHOOK STRIPE
// IMPORTANT : AVANT express.json()
// ============================================

app.post(
  "/api/payments/webhook",
  express.raw({ type: "application/json" }),
  paymentController.webhook
);

// ============================================
// MIDDLEWARE JSON
// ============================================

app.use(express.json({ limit: "30mb" }));
app.use(express.urlencoded({ extended: true }));

// ============================================
// ROUTE PAIEMENT
// ============================================

app.use("/api/payments", paymentRoutes);

// ============================================
// ACCUEIL
// ============================================

app.get("/", (req, res) => {
  res.redirect("/api-docs");
});

// ============================================
// HEALTH CHECK
// ============================================

app.get("/health", (req, res) => {
  const mongoConnected = mongoose.connection.readyState === 1;

  res.status(mongoConnected ? 200 : 503).json({
    status: mongoConnected ? "ok" : "degraded",
    mongodb: mongoConnected ? "connected" : "disconnected",
  });
});

// ============================================
// SWAGGER
// ============================================

app.get("/openapi.json", (req, res) => {
  res.json(openapi);
});

app.get("/api-docs", (req, res) => {
  res.type("html").send(`<!doctype html>
<html lang="fr">
  <head>
    <meta charset="utf-8">
    <title>Concert Ticket API - Swagger</title>
    <link
      rel="stylesheet"
      href="https://unpkg.com/swagger-ui-dist@5/swagger-ui.css"
    >
  </head>
  <body>
    <div id="swagger-ui"></div>

    <script src="https://unpkg.com/swagger-ui-dist@5/swagger-ui-bundle.js"></script>

    <script>
      window.ui = SwaggerUIBundle({
        url: "/openapi.json",
        dom_id: "#swagger-ui"
      });
    </script>
  </body>
</html>`);
});

// ============================================
// ROUTES AUTHENTIFICATION
// ============================================

app.use("/api/auth", require("./routes/authRoutes"));

// ============================================
// ROUTES CONCERTS
// ============================================

app.use("/api/concert", require("./routes/concertRoutes"));

// ============================================
// ROUTES CATEGORIES
// ============================================

app.use("/api/categories", require("./routes/categoryRoutes"));

// ============================================
// ROUTES RESERVATIONS
// ============================================

app.use("/api/reservations", require("./routes/reservationRoutes"));

// ============================================
// ROUTES ADMIN
// ============================================

app.use("/api/admin", require("./routes/adminRoutes"));

// ============================================
// GESTION DES ERREURS
// ============================================

app.use((err, req, res, next) => {
  console.error("Erreur serveur :", err);

  res.status(500).json({
    message: "Erreur serveur",
  });
});

// ============================================
// DEMARRAGE SERVEUR
// ============================================

const PORT = process.env.PORT || 5000;

connectDB()
  .then(() => {
    app.listen(PORT, () => {
      console.log("Serveur sur le port " + PORT);
    });
  })
  .catch((err) => {
    console.error("Erreur connexion MongoDB :", err);
    process.exit(1);
  });
