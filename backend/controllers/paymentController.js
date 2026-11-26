
const stripe = require("../config/stripe");
const axios = require("axios");

const Reservation = require("../models/Reservation");
const TicketCategory = require("../models/TicketCategory");
const Seat = require("../models/Seat");

// ============================================
// CONVERSION TND -> USD
// ============================================

async function convertirTNDenUSD(montantTND) {
  try {
    const response = await axios.get(
      "https://api.exchangerate.fun/latest?base=TND",
      { timeout: 10000 }
    );

    const tauxUSD = response.data.rates?.USD;

    if (!tauxUSD || !Number.isFinite(tauxUSD) || tauxUSD <= 0) {
      throw new Error("Taux USD indisponible.");
    }

    const montantUSD = montantTND * tauxUSD;

    return {
      montantUSD,
      tauxUSD,
      dateTaux: response.data.date || null,
    };
  } catch (error) {
    console.error("Erreur API taux de change:", error.message);
    throw new Error("Impossible de récupérer le taux de change.");
  }
}

// ============================================
// CREATION SESSION STRIPE
// ============================================

exports.createCheckoutSession = async (req, res) => {
  let reservation;

  try {
    const { categorie, quantite, places } = req.body;

    // 1. Validation des données
    const qte = Number(quantite);

    if (
      !categorie ||
      !Array.isArray(places) ||
      places.length === 0 ||
      !qte
    ) {
      return res.status(400).json({
        message: "Données de réservation invalides.",
      });
    }

    if (
      !Number.isInteger(qte) ||
      qte < 1 ||
      qte > 6 ||
      places.length !== qte
    ) {
      return res.status(400).json({
        message: "Nombre de places invalide.",
      });
    }

    // 2. Vérifier les doublons de places
    const selectedSeats = [...new Set(places)];

    if (selectedSeats.length !== qte) {
      return res.status(400).json({
        message: "Les places sélectionnées sont invalides.",
      });
    }

    // 3. Récupérer la catégorie
    const category = await TicketCategory.findById(categorie);

    if (!category) {
      return res.status(404).json({
        message: "Catégorie de ticket introuvable.",
      });
    }

    // 4. Vérifier la quantité restante
    if (category.quantiteRestante < qte) {
      return res.status(400).json({
        message: "Pas assez de places disponibles dans cette catégorie.",
      });
    }

    // 5. Vérifier le prix
    const prixUnitaireTND = Number(category.prix);

    if (
      !Number.isFinite(prixUnitaireTND) ||
      prixUnitaireTND <= 0
    ) {
      return res.status(400).json({
        message: "Prix de catégorie invalide.",
      });
    }

    // 6. Calcul du total en TND
    const montantTND = prixUnitaireTND * qte;

    // 7. Conversion TND -> USD
    const conversion = await convertirTNDenUSD(montantTND);

    const montantUSD = conversion.montantUSD;
    const tauxUSD = conversion.tauxUSD;

    // Stripe utilise les centimes
    const montantCentimes = Math.round(montantUSD * 100);

    if (montantCentimes < 50) {
      return res.status(400).json({
        message: "Le montant minimum pour le paiement est insuffisant.",
      });
    }

    // 8. Vérifier les places dans la base
    const availableSeats = await Seat.find({
      _id: { $in: selectedSeats },
      categorie: categorie,
      statut: "disponible",
    });

    if (availableSeats.length !== qte) {
      return res.status(409).json({
        message: "Une ou plusieurs places ne sont plus disponibles.",
      });
    }

    // ============================================
    // 9. CREATION DE LA RESERVATION
    // ============================================

    reservation = await Reservation.create({
      utilisateur: req.user.id,
      categorie,
      quantite: qte,
      places: selectedSeats,
      statut: "en_attente",
      statutPaiement: "en_attente",
    });

    // ============================================
    // 10. CREATION SESSION STRIPE
    // ============================================

    const session = await stripe.checkout.sessions.create({
      mode: "payment",

      success_url:
        `${process.env.CLIENT_URL}/payment-success?session_id={CHECKOUT_SESSION_ID}`,

      cancel_url:
        `${process.env.CLIENT_URL}/payment-cancel`,

      line_items: [
        {
          price_data: {
            currency: "usd",

            product_data: {
              name: `Ticket de concert - ${category.nom}`,
            },

            unit_amount: montantCentimes,
          },

          quantity: 1,
        },
      ],

      metadata: {
        reservationId: reservation._id.toString(),
        montantTND: montantTND.toFixed(2),
        tauxTND_USD: tauxUSD.toString(),
        montantUSD: montantUSD.toFixed(2),
      },
    });

    // ============================================
    // 11. ENREGISTRER SESSION STRIPE
    // ============================================

    reservation.stripeSessionId = session.id;
    await reservation.save();

    // ============================================
    // 12. REPONSE FRONTEND
    // ============================================

    return res.status(201).json({
      url: session.url,
      sessionId: session.id,
      reservationId: reservation._id,

      montantTND: montantTND.toFixed(2),
      montantUSD: montantUSD.toFixed(2),
      tauxTND_USD: tauxUSD,
      dateTaux: conversion.dateTaux,
    });

  } catch (error) {
    console.error("Erreur paiement:", error);

    // Si Stripe échoue après création de réservation,
    // supprimer la réservation incomplète
    if (reservation && reservation._id) {
      await Reservation.findByIdAndDelete(reservation._id);
    }

    return res.status(500).json({
      message:
        error.message ||
        "Erreur lors de la création du paiement.",
    });
  }
};

// ============================================
// WEBHOOK STRIPE
// ============================================

exports.webhook = async (req, res) => {
  const signature = req.headers["stripe-signature"];

  let event;

  // 1. Vérification de la signature Stripe
  try {
    event = stripe.webhooks.constructEvent(
      req.body,
      signature,
      process.env.STRIPE_WEBHOOK_SECRET
    );
  } catch (err) {
    console.error("Signature webhook invalide:", err.message);

    return res.status(400).send("Webhook invalide");
  }

  // 2. Traitement des événements
  try {
    // ============================================
    // PAIEMENT REUSSI
    // ============================================

    if (event.type === "checkout.session.completed") {
      const session = event.data.object;

      // Vérifier que le paiement est réellement payé
      if (session.payment_status !== "paid") {
        console.log("Session terminée, paiement non encore payé.");

        return res.status(200).json({
          received: true,
        });
      }

      const reservationId = session.metadata?.reservationId;

      if (!reservationId) {
        console.error("Reservation ID manquant dans metadata");

        return res.status(400).send("Reservation ID missing");
      }

      // Vérifier que la réservation existe
      const reservation = await Reservation.findById(reservationId);

      if (!reservation) {
        console.error("Réservation introuvable:", reservationId);

        return res.status(404).send("Reservation not found");
      }

      // Empêcher la confirmation répétée
      if (reservation.statut === "confirmee" &&
          reservation.statutPaiement === "paye") {
        console.log("Paiement déjà traité:", reservationId);

        return res.status(200).json({
          received: true,
          message: "Paiement déjà confirmé",
        });
      }

      // ============================================
      // CONFIRMER LA RESERVATION
      // ============================================

      await Reservation.findByIdAndUpdate(
        reservationId,
        {
          $set: {
            statut: "confirmee",
            statutPaiement: "paye",
            datePaiement: new Date(),
            stripeSessionId: session.id,
          },
        }
      );

      console.log("================================");
      console.log("PAIEMENT CONFIRME");
      console.log("Reservation :", reservationId);
      console.log("Session Stripe :", session.id);
      console.log("Montant USD :", session.metadata.montantUSD);
      console.log("Montant TND :", session.metadata.montantTND);
      console.log("Taux TND/USD :", session.metadata.tauxTND_USD);
      console.log("================================");
    }

    // ============================================
    // SESSION STRIPE EXPIREE
    // ============================================

    if (event.type === "checkout.session.expired") {
      const session = event.data.object;
      const reservationId = session.metadata?.reservationId;

      if (reservationId) {
        await Reservation.findOneAndUpdate(
          {
            _id: reservationId,
            statut: "en_attente",
          },
          {
            $set: {
              statut: "expiree",
              statutPaiement: "non_paye",
            },
          }
        );

        console.log("Session expirée:", reservationId);
      }
    }

    // ============================================
    // PAIEMENT ASYNCHRONE REUSSI
    // ============================================

    if (event.type === "checkout.session.async_payment_succeeded") {
      const session = event.data.object;
      const reservationId = session.metadata?.reservationId;

      if (reservationId) {
        await Reservation.findByIdAndUpdate(
          reservationId,
          {
            $set: {
              statut: "confirmee",
              statutPaiement: "paye",
              datePaiement: new Date(),
              stripeSessionId: session.id,
            },
          }
        );

        console.log("Paiement asynchrone confirmé:", reservationId);
      }
    }

    // ============================================
    // PAIEMENT ASYNCHRONE ECHOUE
    // ============================================

    if (event.type === "checkout.session.async_payment_failed") {
      const session = event.data.object;
      const reservationId = session.metadata?.reservationId;

      if (reservationId) {
        await Reservation.findByIdAndUpdate(
          reservationId,
          {
            $set: {
              statutPaiement: "echoue",
            },
          }
        );

        console.log("Paiement échoué:", reservationId);
      }
    }

    // ============================================
    // AUTRES EVENEMENTS
    // ============================================

    console.log("Webhook traité :", event.type);

    return res.status(200).json({
      received: true,
    });

  } catch (error) {
    console.error("Erreur webhook:", error);

    return res.status(500).json({
      message: "Erreur lors du traitement du webhook.",
    });
  }
};
