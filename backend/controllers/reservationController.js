
const Reservation = require("../models/Reservation");
const TicketCategory = require("../models/TicketCategory");
const Seat = require("../models/Seat");
const notifyAdmins = require("../utils/notifyAdmins");

// ============================================
// PLAN DES PLACES
// ============================================
exports.seatPlan = async (req, res) => {
  try {
    const seats = await Seat.find({ concert: req.params.concertId })
      .populate("categorie", "nom prix")
      .sort({ categorie: 1, rangee: 1, numero: 1 });

    res.json({
      scene: "Scène",
      places: seats.map((seat) => ({
        id: seat._id,
        code: seat.code,
        rangee: seat.rangee,
        numero: seat.numero,
        statut: seat.statut,
        categorie: seat.categorie,
      })),
    });
  } catch (err) {
    res.status(400).json({ message: err.message });
  }
};

// ============================================
// VERIFIER UN BILLET QR
// ============================================
exports.verifierBillet = async (req, res) => {
  try {
    const { code } = req.params;

    // 1. Rechercher la réservation
    const reservation = await Reservation.findOne({ codeTicket: code });

    if (!reservation) {
      return res.status(404).json({
        valide: false,
        message: "Billet introuvable.",
      });
    }

    if (reservation.statut === "annulee") {
      return res.status(400).json({
        valide: false,
        message: "Ce billet correspond à une réservation annulée.",
      });
    }

    if (reservation.ticketUtilise) {
      return res.status(400).json({
        valide: false,
        dejaUtilise: true,
        message: "Ce billet a déjà été scanné.",
        dateValidation: reservation.dateValidation,
      });
    }
    // Vérifier si le concert a lieu aujourd'hui
const reservationDate = await Reservation.findById(reservation._id)
  .populate({
    path: "categorie",
    populate: {
      path: "concert",
    },
  });

const dateConcert = reservationDate?.categorie?.concert?.date;

if (!dateConcert) {
  return res.status(400).json({
    valide: false,
    message: "Date du concert introuvable.",
  });
}

const aujourdHui = new Date();
const jourConcert = new Date(dateConcert);

// Comparer uniquement le jour, le mois et l'année
const dateScan = aujourdHui.toLocaleDateString("fr-FR", {
  timeZone: "Africa/Tunis",
});

const dateEvenement = jourConcert.toLocaleDateString("fr-FR", {
  timeZone: "Africa/Tunis",
});

if (dateScan !== dateEvenement) {
  return res.status(403).json({
    valide: false,
    message: `Billet refusé. Ce concert est prévu le ${jourConcert.toLocaleDateString("fr-FR", {
      timeZone: "Africa/Tunis",
    })}. Le scan est autorisé uniquement le jour du concert.`,
  });
}
    if (reservation.statut !== "confirmee") {
      return res.status(400).json({
        valide: false,
        message: "Réservation non confirmée.",
      });
    }

    // 2. Valider le billet de manière atomique
    const billetValide = await Reservation.findOneAndUpdate(
      {
        _id: reservation._id,
        statut: "confirmee",
        ticketUtilise: false,
      },
      {
        $set: {
          ticketUtilise: true,
          dateValidation: new Date(),
        },
      },
      { new: true }
    );

    if (!billetValide) {
      return res.status(400).json({
        valide: false,
        dejaUtilise: true,
        message: "Billet déjà validé par un autre scan.",
      });
    }

    // 3. Récupérer les informations complètes après validation
    const reservationComplete = await Reservation.findById(
      billetValide._id
    )
      .populate("utilisateur", "nom prenom email telephone")
      .populate({
        path: "categorie",
        populate: {
          path: "concert",
        },
      })
      .populate("places");

    // 4. Retourner les informations complètes au frontend
    return res.status(200).json({
      valide: true,
      message: "Billet valide. Entrée autorisée.",
      reservation: reservationComplete,
    });

  } catch (error) {
    console.error("Erreur vérification billet :", error);

    return res.status(500).json({
      valide: false,
      message: "Erreur serveur lors de la vérification.",
    });
  }
};

// ============================================
// CREER UNE RESERVATION
// ============================================
exports.create = async (req, res) => {
  const { categorie, quantite, places } = req.body;
// Vérifier que le concert n'est pas passé
const category = await TicketCategory.findById(categorie).populate("concert");

if (!category || !category.concert) {
  return res.status(404).json({
    message: "Catégorie ou concert introuvable.",
  });
}

const dateConcert = new Date(category.concert.date);
const aujourdHui = new Date();

dateConcert.setHours(0, 0, 0, 0);
aujourdHui.setHours(0, 0, 0, 0);

if (dateConcert < aujourdHui) {
  return res.status(403).json({
    message: "Ce concert est terminé. Les réservations ne sont plus disponibles.",
  });
}
  const selectedSeats = Array.isArray(places)
    ? [...new Set(places)]
    : [];

  const qte = Number(quantite || selectedSeats.length);

  if (
    !categorie ||
    !Number.isInteger(qte) ||
    qte < 1 ||
    qte > 6
  ) {
    return res.status(400).json({
      message: "Quantité invalide (entre 1 et 6).",
    });
  }

  if (selectedSeats.length !== qte) {
    return res.status(400).json({
      message: "Sélectionnez exactement les places réservées.",
    });
  }

  let seatsReserved = false;
  let categoryUpdated = false;

  try {
    // 1. Vérifier que les places existent et appartiennent à la catégorie
    const seats = await Seat.find({
      _id: { $in: selectedSeats },
      categorie,
      statut: "disponible",
    });

    if (seats.length !== qte) {
      return res.status(409).json({
        message: "Une ou plusieurs places ne sont plus disponibles.",
      });
    }

    
    

    // 2. Réserver les places disponibles
    const claimed = await Seat.updateMany(
      {
        _id: { $in: selectedSeats },
        categorie,
        statut: "disponible",
      },
      {
        $set: { statut: "occupee" },
      }
    );

    if (claimed.modifiedCount !== qte) {
      // Libérer uniquement les places de cette catégorie
      // qui font partie de la sélection
      await Seat.updateMany(
        {
          _id: { $in: selectedSeats },
          categorie,
          statut: "occupee",
        },
        {
          $set: { statut: "disponible" },
        }
      );

      return res.status(409).json({
        message: "Une ou plusieurs places viennent d'être réservées.",
      });
    }

    seatsReserved = true;

    // 3. Décrémenter le stock de la catégorie
    const cat = await TicketCategory.findOneAndUpdate(
      {
        _id: categorie,
        quantiteRestante: { $gte: qte },
      },
      {
        $inc: { quantiteRestante: -qte },
      },
      {
        new: true,
      }
    );

    if (!cat) {
      await Seat.updateMany(
        {
          _id: { $in: selectedSeats },
          categorie,
          statut: "occupee",
        },
        {
          $set: { statut: "disponible" },
        }
      );

      seatsReserved = false;

      return res.status(400).json({
        message: "Plus assez de places disponibles.",
      });
    }

    categoryUpdated = true;

    // 4. Créer la réservation
    const reservation = await Reservation.create({
      utilisateur: req.user.id,
      categorie,
      quantite: qte,
      places: selectedSeats,
      statut: "confirmee",
    });

    // 5. Récupérer les détails des places
    const reservationComplete = await Reservation.findById(
      reservation._id
    ).populate("places", "code rangee numero");

    // 6. Répondre au client
    res.status(201).json(reservationComplete);

    // 7. Notification des administrateurs
    try {
      await notifyAdmins(
        "reservation",
        "Nouvelle réservation effectuée !",
        "/admin/reservations"
      );
    } catch (notificationError) {
      console.error(
        "Erreur notification admin :",
        notificationError.message
      );
    }
  } catch (err) {
    console.error("Erreur réservation :", err);

    // Annuler les modifications si la création échoue
    try {
      if (categoryUpdated) {
        await TicketCategory.findByIdAndUpdate(
          categorie,
          { $inc: { quantiteRestante: qte } }
        );
      }

      if (seatsReserved) {
        await Seat.updateMany(
          {
            _id: { $in: selectedSeats },
            categorie,
            statut: "occupee",
          },
          {
            $set: { statut: "disponible" },
          }
        );
      }
    } catch (rollbackError) {
      console.error("Erreur lors de l'annulation :", rollbackError);
    }

    if (!res.headersSent) {
      return res.status(500).json({
        message: "Erreur lors de la création de la réservation.",
      });
    }
  }
};

// ============================================
// MES RESERVATIONS
// ============================================
exports.mine = async (req, res) => {
  try {
    const list = await Reservation.find({
      utilisateur: req.user.id,
    })
      .populate({
        path: "categorie",
        select: "nom prix concert",
        populate: {
          path: "concert",
          select: "titre date lieu affiche dateLimiteAnnulation",
        },
      })
      .sort({ createdAt: -1 });

    res.json(list);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

// ============================================
// ANNULER UNE RESERVATION
// ============================================
exports.cancel = async (req, res) => {
  try {
    const existing = await Reservation.findOne({
      _id: req.params.id,
      utilisateur: req.user.id,
      statut: "confirmee",
    }).populate({
      path: "categorie",
      select: "concert",
      populate: {
        path: "concert",
        select: "dateLimiteAnnulation",
      },
    });

    if (!existing) {
      return res.status(404).json({
        message: "Réservation introuvable ou déjà annulée.",
      });
    }

    // Interdire l'annulation après la validation du billet
    if (existing.ticketUtilise) {
      return res.status(403).json({
        message: "Ce billet a déjà été utilisé. Annulation impossible.",
      });
    }

    const deadline = existing.categorie?.concert?.dateLimiteAnnulation;

    if (deadline && new Date() > new Date(deadline)) {
      return res.status(403).json({
        message: "La date limite d'annulation est dépassée.",
      });
    }

    // Annulation atomique
    const r = await Reservation.findOneAndUpdate(
      {
        _id: req.params.id,
        utilisateur: req.user.id,
        statut: "confirmee",
        ticketUtilise: false,
      },
      {
        $set: { statut: "annulee" },
      },
      { new: true }
    );

    if (!r) {
      return res.status(404).json({
        message: "Réservation introuvable ou déjà annulée.",
      });
    }

    // Restaurer la quantité de billets
    await TicketCategory.findByIdAndUpdate(
      r.categorie,
      { $inc: { quantiteRestante: r.quantite } }
    );

    // Libérer les places
    if (r.places && r.places.length) {
      await Seat.updateMany(
        {
          _id: { $in: r.places },
          statut: "occupee",
        },
        {
          $set: { statut: "disponible" },
        }
      );
    }

    // Notification administrateurs
    try {
      await notifyAdmins(
        "annulation",
        "Un utilisateur vient d'annuler une réservation.",
        "/admin/reservations"
      );
    } catch (notificationError) {
      console.error(
        "Erreur notification admin :",
        notificationError.message
      );
    }

    res.json(r);
  } catch (err) {
    console.error("Erreur annulation :", err);
    res.status(500).json({ message: err.message });
  }
};
